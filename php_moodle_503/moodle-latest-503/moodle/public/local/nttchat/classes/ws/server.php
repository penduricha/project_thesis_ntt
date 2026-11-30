<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace local_nttchat\ws;

defined('MOODLE_INTERNAL') || die();

/**
 * Máy chủ WebSocket chạy lâu cho chat (một tiến trình PHP CLI, vòng lặp stream_select, không cần thư viện ngoài).
 *
 * Vai trò: CHỈ đẩy tin từ máy chủ xuống trình duyệt (server push). Mọi thao tác ghi (gửi tin, gõ chữ...) vẫn đi qua
 * AJAX của Moodle nên giữ nguyên kiểm tra quyền, chặn người dùng, quyền riêng tư của lõi. Luồng:
 *
 *   1. Trình duyệt xin vé (token) qua AJAX, mở WebSocket, gửi {"t":"auth","token":...} làm tin đầu tiên.
 *   2. Moodle (observer) PUBLISH sự kiện {"to":[id...],"msg":"<json>"} lên kênh Redis; máy chủ này SUBSCRIBE
 *      và chuyển nguyên văn "msg" tới mọi kết nối của những người nhận.
 *   3. Khi nối lại, trình duyệt gọi local_nttchat_get_updates để bù những tin lỡ (hộp thư Redis Stream).
 *
 * Giới hạn đã biết: stream_select dùng select(2) nên tối đa khoảng 1000 kết nối đồng thời mỗi tiến trình (FD_SETSIZE).
 * Đủ cho một lớp học / một khoa; lớn hơn thì chạy sau proxy với nhiều tiến trình hoặc thay bằng Swoole / Workerman.
 * Chỉ chạy MỘT tiến trình cho mỗi site (bộ nhớ chống dùng lại vé nằm trong tiến trình).
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class server {
    /** @var array Tuỳ chọn mặc định. */
    private const DEFAULTS = [
        'host' => '127.0.0.1',
        'port' => 8081,
        'secret' => '',
        'redis' => [],
        'channel' => 'nttchat:ws',
        'origins' => [],
        'allowemptyorigin' => false,
        'maxconnections' => 900,
        'maxperip' => 200,
        'maxperuser' => 8,
        'authtimeout' => 10,
        'pinginterval' => 25,
        'pongtimeout' => 15,
        'maxframe' => 4096,
        'maxbuffer' => 1048576,
        'maxlifetime' => 28800,
        'ratelimit' => 30,
    ];

    /** @var array */
    private array $o;

    /** @var resource|null */
    private $listener = null;

    /** @var connection[] id => kết nối */
    private array $conns = [];

    /** @var array<int, array<int, true>> userid => [id kết nối => true] */
    private array $byuser = [];

    /** @var array<string, int> Mã dùng một lần (jti) của vé đã dùng => hạn của vé. */
    private array $usedjti = [];

    /** @var redis_subscriber|null */
    private ?redis_subscriber $subscriber = null;

    /** @var callable|null */
    private $logger;

    /** @var bool */
    private bool $stop = false;

    /** @var float */
    private float $started = 0.0;

    /** @var float */
    private float $lastsweep = 0.0;

    /** @var array Bộ đếm cho /health. */
    private array $stats = ['accepted' => 0, 'authenticated' => 0, 'rejected' => 0, 'delivered' => 0, 'dropped' => 0];

    /**
     * @param array $options Xem {@see self::DEFAULTS}.
     * @param callable|null $logger function(string $line): void
     */
    public function __construct(array $options, ?callable $logger = null) {
        $this->o = array_replace(self::DEFAULTS, $options);
        $this->o['origins'] = array_values(array_filter(array_map([self::class, 'normalize_origin'], (array) $this->o['origins'])));
        $this->logger = $logger;
        if (strlen((string) $this->o['secret']) < 32) {
            throw new \InvalidArgumentException('khoá bí mật quá ngắn (cần ít nhất 32 ký tự)');
        }
    }

    /**
     * Chuẩn hoá một Origin hoặc URL về dạng scheme://host[:port] chữ thường, bỏ cổng mặc định (trình duyệt cũng gửi như vậy).
     *
     * @param string $url
     * @return string|null null nếu không phải URL http(s) hợp lệ.
     */
    public static function normalize_origin(string $url): ?string {
        $parts = parse_url(trim($url));
        if (!$parts || empty($parts['scheme']) || empty($parts['host'])) {
            return null;
        }
        $scheme = strtolower($parts['scheme']);
        if ($scheme !== 'http' && $scheme !== 'https') {
            return null;
        }
        $host = strtolower($parts['host']);
        $port = $parts['port'] ?? null;
        if ($port !== null && !(($scheme === 'http' && $port === 80) || ($scheme === 'https' && $port === 443))) {
            return "$scheme://$host:$port";
        }
        return "$scheme://$host";
    }

    /**
     * Địa chỉ có phải loopback không.
     *
     * @param string $ip
     * @return bool
     */
    public static function is_loopback(string $ip): bool {
        return $ip === '::1' || $ip === '127.0.0.1' || strncmp($ip, '127.', 4) === 0;
    }

    /**
     * Tách địa chỉ IP khỏi "ip:port" / "[ipv6]:port" của stream_socket_get_name.
     *
     * @param string $name
     * @return string
     */
    public static function ip_of(string $name): string {
        $pos = strrpos($name, ':');
        $ip = $pos === false ? $name : substr($name, 0, $pos);
        return trim($ip, '[]');
    }

    /**
     * Mở cổng lắng nghe và chạy cho tới khi nhận tín hiệu dừng.
     *
     * @throws \RuntimeException Không mở được cổng.
     */
    public function run(): void {
        $address = 'tcp://' . $this->o['host'] . ':' . $this->o['port'];
        $this->listener = @stream_socket_server($address, $errno, $errstr);
        if (!$this->listener) {
            throw new \RuntimeException("không mở được $address: $errstr ($errno)");
        }
        stream_set_blocking($this->listener, false);
        $this->started = microtime(true);
        $this->log("đang nghe $address, tối đa {$this->o['maxconnections']} kết nối");

        if (!empty($this->o['redis']['host'])) {
            $this->subscriber = new redis_subscriber(
                $this->o['redis'],
                (string) $this->o['channel'],
                [$this, 'on_redis_message'],
                fn(string $line) => $this->log($line)
            );
        } else {
            $this->log('CẢNH BÁO: chưa cấu hình Redis, sẽ không nhận được sự kiện nào để đẩy xuống trình duyệt');
        }

        if (function_exists('pcntl_async_signals')) {
            pcntl_async_signals(true);
            foreach ([SIGTERM, SIGINT] as $signal) {
                pcntl_signal($signal, function () {
                    $this->stop = true;
                });
            }
        }

        while (!$this->stop) {
            $now = microtime(true);
            $read = [$this->listener];
            $write = [];
            foreach ($this->conns as $c) {
                if ($c->state !== connection::CLOSING) {
                    $read[] = $c->socket;
                }
                if ($c->out !== '') {
                    $write[] = $c->socket;
                }
            }
            $redissocket = $this->subscriber ? $this->subscriber->socket() : null;
            if ($redissocket) {
                $read[] = $redissocket;
            }
            $except = null;
            if (@stream_select($read, $write, $except, 1, 0) === false) {
                continue; // Bị ngắt bởi tín hiệu.
            }
            $now = microtime(true);
            foreach ($read as $socket) {
                if ($socket === $this->listener) {
                    $this->accept($now);
                } else if ($socket === $redissocket) {
                    $this->subscriber->on_readable($now);
                } else if (isset($this->conns[(int) $socket])) {
                    $this->on_readable($this->conns[(int) $socket], $now);
                }
            }
            foreach ($write as $socket) {
                if (isset($this->conns[(int) $socket])) {
                    $this->flush($this->conns[(int) $socket]);
                }
            }
            if ($now - $this->lastsweep >= 1.0) {
                $this->lastsweep = $now;
                $this->sweep($now);
            }
        }
        $this->shutdown();
    }

    /**
     * Xin dừng vòng lặp (dùng cho kiểm thử hoặc tín hiệu).
     */
    public function stop(): void {
        $this->stop = true;
    }

    /**
     * Có tin từ kênh Redis.
     *
     * @param string $payload
     */
    public function on_redis_message(string $payload): void {
        $data = json_decode($payload, true);
        if (!is_array($data)) {
            return;
        }
        if (($data['ctl'] ?? '') === 'kick') {
            if (isset($data['u']) && is_int($data['u'])) {
                $this->kick($data['u'], isset($data['s']) && is_string($data['s']) ? $data['s'] : null);
            }
            return;
        }
        if (
            !isset($data['to'], $data['msg']) || !is_array($data['to']) || !is_string($data['msg'])
            || $data['msg'] === '' || $data['msg'][0] !== '{'
        ) {
            return;
        }
        $this->deliver(array_map('intval', $data['to']), $data['msg']);
    }

    /**
     * Gửi một tin JSON cho mọi kết nối của các người dùng đã chọn.
     *
     * @param int[] $userids
     * @param string $json
     */
    private function deliver(array $userids, string $json): void {
        $frame = protocol::encode(protocol::OP_TEXT, $json);
        foreach (array_unique($userids) as $userid) {
            foreach (array_keys($this->byuser[$userid] ?? []) as $id) {
                if (isset($this->conns[$id]) && $this->conns[$id]->state === connection::OPEN) {
                    $this->queue($this->conns[$id], $frame);
                    $this->stats['delivered']++;
                }
            }
        }
    }

    /**
     * Cắt kết nối của một người dùng (đăng xuất, bị khoá, bị xoá).
     *
     * @param int $userid
     * @param string|null $tag Nhãn phiên; null = mọi phiên của người dùng.
     */
    private function kick(int $userid, ?string $tag): void {
        foreach (array_keys($this->byuser[$userid] ?? []) as $id) {
            $c = $this->conns[$id] ?? null;
            if ($c && ($tag === null || $c->tag === $tag)) {
                $this->close($c, protocol::CLOSE_AUTH, 'logged out');
            }
        }
    }

    /**
     * @param float $now
     */
    private function accept(float $now): void {
        while (($socket = @stream_socket_accept($this->listener, 0, $peername)) !== false) {
            stream_set_blocking($socket, false);
            $this->stats['accepted']++;
            $peer = self::ip_of((string) $peername);
            if (count($this->conns) >= $this->o['maxconnections']) {
                @fwrite($socket, protocol::http_response(503, 'busy'));
                @fclose($socket);
                $this->stats['rejected']++;
                continue;
            }
            // Id kết nối = id tài nguyên socket (duy nhất trong tiến trình, không tái sử dụng), nên tra ngược từ stream_select được.
            $c = new connection((int) $socket, $socket, $peer, $now);
            $c->deadline = $now + $this->o['authtimeout'];
            $this->conns[$c->id] = $c;
        }
    }

    /**
     * @param connection $c
     * @param float $now
     */
    private function on_readable(connection $c, float $now): void {
        $chunk = @fread($c->socket, 16384);
        if ($chunk === false || ($chunk === '' && feof($c->socket))) {
            $this->drop($c);
            return;
        }
        if ($chunk === '') {
            return;
        }
        $c->lastrx = $now;
        $c->awaitingpong = null;
        $c->in .= $chunk;
        if ($c->state === connection::HTTP) {
            $this->on_http($c, $now);
        }
        if ($c->state === connection::AUTH || $c->state === connection::OPEN) {
            $this->on_frames($c, $now);
        }
    }

    /**
     * Xử lý phần đầu HTTP: nâng cấp lên WebSocket, hoặc trả lời /health.
     *
     * @param connection $c
     * @param float $now
     */
    private function on_http(connection $c, float $now): void {
        try {
            $request = protocol::parse_request($c->in);
            if ($request === null) {
                return;
            }
            $key = protocol::websocket_key($request);
        } catch (protocol_exception $e) {
            $this->reject($c, $e->closecode === protocol::CLOSE_TOO_BIG ? 431 : 400, 'bad request');
            return;
        }
        $c->in = (string) substr($c->in, $request['length']);

        if ($key === null) {
            if ($request['method'] === 'GET' && $request['path'] === '/health' && self::is_loopback($c->peer)) {
                $this->reject($c, 200, json_encode($this->health()), 'application/json');
            } else {
                $this->reject($c, 426, 'WebSocket only');
            }
            return;
        }

        // Đứng sau proxy chạy cùng máy thì IP thật nằm ở phần cuối X-Forwarded-For (phần proxy tin cậy tự nối vào).
        if (self::is_loopback($c->peer) && !empty($request['headers']['x-forwarded-for'])) {
            $chain = array_map('trim', explode(',', $request['headers']['x-forwarded-for']));
            $c->ip = (string) end($chain);
        }
        $origin = $request['headers']['origin'] ?? '';
        if ($origin === '' ? !$this->o['allowemptyorigin'] : !in_array(self::normalize_origin($origin), $this->o['origins'], true)) {
            $this->log("từ chối Origin '$origin' từ {$c->ip}");
            $this->reject($c, 403, 'origin not allowed');
            return;
        }
        $sameip = 0;
        foreach ($this->conns as $other) {
            $sameip += $other->ip === $c->ip ? 1 : 0;
        }
        if ($sameip > $this->o['maxperip']) {
            $this->reject($c, 503, 'too many connections');
            return;
        }

        $c->state = connection::AUTH;
        $c->deadline = $now + $this->o['authtimeout'];
        $this->queue($c, protocol::handshake_response($key));
    }

    /**
     * @param connection $c
     * @param float $now
     */
    private function on_frames(connection $c, float $now): void {
        while ($c->state === connection::AUTH || $c->state === connection::OPEN) {
            try {
                $frame = protocol::decode($c->in, (int) $this->o['maxframe']);
            } catch (protocol_exception $e) {
                $this->close($c, $e->closecode, $e->getMessage());
                return;
            }
            if ($frame === null) {
                return;
            }
            try {
                $this->on_frame($c, $frame, $now);
            } catch (protocol_exception $e) {
                $this->close($c, $e->closecode, $e->getMessage());
                return;
            }
        }
    }

    /**
     * @param connection $c
     * @param array $frame fin, opcode, payload
     * @param float $now
     * @throws protocol_exception
     */
    private function on_frame(connection $c, array $frame, float $now): void {
        switch ($frame['opcode']) {
            case protocol::OP_PING:
                $this->queue($c, protocol::encode(protocol::OP_PONG, $frame['payload']));
                return;
            case protocol::OP_PONG:
                return;
            case protocol::OP_CLOSE:
                $this->on_close_frame($c, $frame['payload']);
                return;
            case protocol::OP_TEXT:
            case protocol::OP_BINARY:
                if ($c->fragop !== null) {
                    throw new protocol_exception('new data frame during fragmented message');
                }
                $c->fragop = $frame['opcode'];
                $c->fragdata = '';
                break;
            case protocol::OP_CONTINUATION:
                if ($c->fragop === null) {
                    throw new protocol_exception('unexpected continuation frame');
                }
                break;
        }
        $c->fragdata .= $frame['payload'];
        if (strlen($c->fragdata) > $this->o['maxframe']) {
            throw new protocol_exception('message too large', protocol::CLOSE_TOO_BIG);
        }
        if (!$frame['fin']) {
            return;
        }
        $opcode = $c->fragop;
        $data = $c->fragdata;
        $c->fragop = null;
        $c->fragdata = '';
        if ($opcode === protocol::OP_BINARY) {
            throw new protocol_exception('binary not supported', protocol::CLOSE_UNSUPPORTED);
        }
        if (!protocol::is_utf8($data)) {
            throw new protocol_exception('invalid utf-8', protocol::CLOSE_INVALID_DATA);
        }
        $this->on_message($c, $data, $now);
    }

    /**
     * @param connection $c
     * @param string $payload
     */
    private function on_close_frame(connection $c, string $payload): void {
        $len = strlen($payload);
        $code = protocol::CLOSE_NORMAL;
        if ($len === 1) {
            $code = protocol::CLOSE_PROTOCOL;
        } else if ($len >= 2) {
            $code = unpack('n', $payload)[1];
            if (!protocol::is_valid_close_code($code) || !protocol::is_utf8(substr($payload, 2))) {
                $code = protocol::CLOSE_PROTOCOL;
            }
        }
        $this->close($c, $code === 1005 ? protocol::CLOSE_NORMAL : $code, '');
    }

    /**
     * Tin nhắn ứng dụng (JSON) từ trình duyệt. Chỉ có hai loại: auth và ping.
     *
     * @param connection $c
     * @param string $text
     * @param float $now
     */
    private function on_message(connection $c, string $text, float $now): void {
        if ($now - $c->ratewindow > 10) {
            $c->ratewindow = $now;
            $c->ratecount = 0;
        }
        if (++$c->ratecount > $this->o['ratelimit']) {
            $this->close($c, protocol::CLOSE_POLICY, 'rate limit');
            return;
        }
        $data = json_decode($text, true);
        if (!is_array($data) || !isset($data['t']) || !is_string($data['t'])) {
            $this->close($c, protocol::CLOSE_INVALID_DATA, 'bad message');
            return;
        }
        if ($c->state === connection::AUTH) {
            $this->authenticate($c, $data, $now);
            return;
        }
        if ($data['t'] === 'ping') {
            $this->queue($c, protocol::encode(protocol::OP_TEXT, '{"t":"pong"}'));
        }
        // Loại khác: bỏ qua (cho phép thêm loại mới ở phía trình duyệt mà không làm gãy kết nối cũ).
    }

    /**
     * @param connection $c
     * @param array $data
     * @param float $now
     */
    private function authenticate(connection $c, array $data, float $now): void {
        $claims = $data['t'] === 'auth' && isset($data['token']) && is_string($data['token'])
            ? token::verify($data['token'], (string) $this->o['secret'], (int) $now)
            : null;
        if ($claims === null || isset($this->usedjti[$claims['j']])) {
            $this->stats['rejected']++;
            $this->close($c, protocol::CLOSE_AUTH, 'invalid token');
            return;
        }
        $this->usedjti[$claims['j']] = $claims['e'];
        $c->userid = $claims['u'];
        $c->tag = $claims['s'];
        $c->state = connection::OPEN;
        $c->deadline = null;
        $this->byuser[$c->userid][$c->id] = true;
        $this->stats['authenticated']++;

        // Quá số kết nối của một người dùng (mở quá nhiều tab): cắt kết nối cũ nhất.
        while (count($this->byuser[$c->userid]) > $this->o['maxperuser']) {
            $oldest = null;
            foreach (array_keys($this->byuser[$c->userid]) as $id) {
                if ($id !== $c->id && ($oldest === null || $this->conns[$id]->connectedat < $oldest->connectedat)) {
                    $oldest = $this->conns[$id];
                }
            }
            if ($oldest === null) {
                break;
            }
            $this->close($oldest, protocol::CLOSE_REPLACED, 'too many connections for this user');
        }
        $this->queue($c, protocol::encode(protocol::OP_TEXT, json_encode([
            't' => 'ready',
            'uid' => $c->userid,
            'ping' => (int) $this->o['pinginterval'],
        ])));
        $this->log("user {$c->userid} vào ({$c->ip}), " . count($this->conns) . ' kết nối');
    }

    /**
     * Đóng kết nối có lời chào: gửi khung đóng rồi đóng socket khi gửi xong.
     *
     * @param connection $c
     * @param int $code
     * @param string $reason
     */
    private function close(connection $c, int $code, string $reason = ''): void {
        if ($c->state === connection::CLOSING) {
            return;
        }
        $this->queue($c, protocol::close_frame($code, $reason));
        $this->finish($c);
    }

    /**
     * Trả lời HTTP thường rồi đóng.
     *
     * @param connection $c
     * @param int $status
     * @param string $body
     * @param string $type
     */
    private function reject(connection $c, int $status, string $body, string $type = 'text/plain; charset=utf-8'): void {
        if ($status >= 400) {
            $this->stats['rejected']++;
        }
        $this->queue($c, protocol::http_response($status, $body, $type));
        $this->finish($c);
    }

    /**
     * Chuyển sang trạng thái đóng: ngừng đọc, gửi nốt bộ đệm rồi đóng socket (sweep dọn nếu bộ đệm không cạn).
     *
     * @param connection $c
     */
    private function finish(connection $c): void {
        if (!isset($this->conns[$c->id])) {
            return;
        }
        $c->state = connection::CLOSING;
        $c->closeby = microtime(true) + 3;
        unset($this->byuser[$c->userid][$c->id]);
        if ($c->userid && empty($this->byuser[$c->userid])) {
            unset($this->byuser[$c->userid]);
        }
        $this->flush($c);
        if (isset($this->conns[$c->id]) && $c->out === '') {
            $this->drop($c);
        }
    }

    /**
     * Thêm dữ liệu vào hàng chờ gửi và gửi ngay phần gửi được.
     *
     * @param connection $c
     * @param string $data
     */
    private function queue(connection $c, string $data): void {
        $c->out .= $data;
        if (strlen($c->out) > $this->o['maxbuffer']) {
            // Trình duyệt đọc quá chậm: bỏ để không phình bộ nhớ của máy chủ.
            $this->stats['dropped']++;
            $this->log("user {$c->userid}: bộ đệm gửi quá lớn, ngắt kết nối");
            $this->drop($c);
            return;
        }
        $this->flush($c);
    }

    /**
     * @param connection $c
     */
    private function flush(connection $c): void {
        while ($c->out !== '') {
            $written = @fwrite($c->socket, $c->out);
            if ($written === false) {
                $this->drop($c);
                return;
            }
            if ($written === 0) {
                return; // Socket đầy, chờ lần stream_select báo ghi được.
            }
            $c->out = (string) substr($c->out, $written);
        }
        if ($c->state === connection::CLOSING) {
            $this->drop($c);
        }
    }

    /**
     * Gỡ kết nối khỏi mọi bảng và đóng socket.
     *
     * @param connection $c
     */
    private function drop(connection $c): void {
        if (!isset($this->conns[$c->id])) {
            return;
        }
        unset($this->conns[$c->id]);
        if ($c->userid) {
            unset($this->byuser[$c->userid][$c->id]);
            if (empty($this->byuser[$c->userid])) {
                unset($this->byuser[$c->userid]);
            }
        }
        @fclose($c->socket);
    }

    /**
     * Việc dọn dẹp mỗi giây: quá hạn xác thực, ping, hết tuổi thọ, vé cũ, nối lại Redis.
     *
     * @param float $now
     */
    private function sweep(float $now): void {
        foreach ($this->conns as $c) {
            if ($c->state === connection::CLOSING) {
                if ($c->closeby !== null && $now > $c->closeby) {
                    $this->drop($c);
                }
                continue;
            }
            if ($c->deadline !== null && $now > $c->deadline) {
                $c->state === connection::HTTP ? $this->reject($c, 400, 'timeout') : $this->close($c, protocol::CLOSE_AUTH, 'auth timeout');
                continue;
            }
            if ($c->state !== connection::OPEN) {
                continue;
            }
            if ($now - $c->connectedat > $this->o['maxlifetime']) {
                $this->close($c, protocol::CLOSE_GOING_AWAY, 'reconnect');
                continue;
            }
            if ($c->awaitingpong !== null) {
                if ($now - $c->awaitingpong > $this->o['pongtimeout']) {
                    $this->drop($c);
                }
            } else if ($now - $c->lastrx > $this->o['pinginterval']) {
                $c->awaitingpong = $now;
                $this->queue($c, protocol::encode(protocol::OP_PING, ''));
            }
        }
        if ($this->usedjti) {
            $time = (int) $now;
            foreach ($this->usedjti as $jti => $expires) {
                if ($expires < $time) {
                    unset($this->usedjti[$jti]);
                }
            }
        }
        if ($this->subscriber) {
            $this->subscriber->tick($now);
        }
    }

    /**
     * Số liệu cho /health.
     *
     * @return array
     */
    public function health(): array {
        return [
            'ok' => true,
            'redis' => $this->subscriber ? $this->subscriber->is_ready() : false,
            'connections' => count($this->conns),
            'users' => count($this->byuser),
            'uptime' => (int) (microtime(true) - $this->started),
            'stats' => $this->stats,
        ];
    }

    /**
     * Tắt máy chủ: báo các kết nối "đang đi" để trình duyệt nối lại ngay khi máy chủ bật lại.
     */
    private function shutdown(): void {
        $this->log('đang dừng...');
        foreach ($this->conns as $c) {
            if ($c->state === connection::OPEN) {
                @fwrite($c->socket, protocol::close_frame(protocol::CLOSE_GOING_AWAY, 'server restart'));
            }
            @fclose($c->socket);
        }
        $this->conns = [];
        $this->byuser = [];
        if ($this->subscriber) {
            $this->subscriber->close();
        }
        if ($this->listener) {
            @fclose($this->listener);
        }
    }

    /**
     * @param string $line
     */
    private function log(string $line): void {
        if ($this->logger) {
            ($this->logger)($line);
        }
    }
}
