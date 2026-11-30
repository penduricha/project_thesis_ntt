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
 * Người nghe kênh Redis pub/sub, viết bằng socket thuần (giao thức RESP) để nằm chung vòng lặp stream_select với các
 * kết nối WebSocket. Lệnh SUBSCRIBE của phpredis chặn tiến trình cho tới khi có tin nên không dùng được ở đây.
 *
 * Chỉ cần ba lệnh: AUTH, SUBSCRIBE, PING. Mất kết nối thì tự nối lại theo bước lùi luỹ thừa (tối đa 15 giây).
 * Tin phát khi đang mất kết nối là mất (pub/sub không lưu); trình duyệt bù lại bằng hộp thư Redis Stream
 * (local_nttchat_get_updates) sau khi WebSocket nối lại.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class redis_subscriber {
    /** @var int Một tin lớn hơn mức này (byte) là bất thường: ngắt kết nối thay vì nuốt bộ nhớ. */
    public const MAX_BULK = 1048576;

    /** @var int Số giây giữa hai lệnh PING giữ kết nối. */
    public const PING_INTERVAL = 20;

    /** @var int Bước lùi tối đa khi nối lại (giây). */
    public const MAX_BACKOFF = 15;

    /** @var resource|null */
    private $socket = null;

    /** @var string Dữ liệu đã nhận nhưng chưa phân tích hết. */
    private string $buffer = '';

    /** @var bool Đã nhận xác nhận SUBSCRIBE. */
    private bool $subscribed = false;

    /** @var int Số lần nối thất bại liên tiếp. */
    private int $failures = 0;

    /** @var float Thời điểm được phép thử nối lại. */
    private float $nextattempt = 0.0;

    /** @var float Lần gửi PING gần nhất. */
    private float $lastping = 0.0;

    /** @var callable Gọi với (string $payload) mỗi khi có một tin. */
    private $onmessage;

    /** @var callable|null Gọi với (string $text) để ghi nhật ký. */
    private $logger;

    /** @var array */
    private array $config;

    /** @var string */
    private string $channel;

    /**
     * @param array $config host, port, user, pass, timeout (giống $CFG->local_nttchat_redis).
     * @param string $channel Tên kênh.
     * @param callable $onmessage function(string $payload): void
     * @param callable|null $logger function(string $text): void
     */
    public function __construct(array $config, string $channel, callable $onmessage, ?callable $logger = null) {
        $this->config = $config;
        $this->channel = $channel;
        $this->onmessage = $onmessage;
        $this->logger = $logger;
    }

    /**
     * Socket để đưa vào stream_select, hoặc null khi đang mất kết nối.
     *
     * @return resource|null
     */
    public function socket() {
        return $this->socket;
    }

    /**
     * Đã nhận xác nhận SUBSCRIBE (tức là sẽ nhận được tin).
     *
     * @return bool
     */
    public function is_ready(): bool {
        return $this->socket !== null && $this->subscribed;
    }

    /**
     * Gọi định kỳ (mỗi giây): nối lại nếu đang mất kết nối, gửi PING nếu để lâu.
     *
     * @param float $now
     */
    public function tick(float $now): void {
        if ($this->socket === null) {
            if ($now >= $this->nextattempt) {
                $this->connect($now);
            }
            return;
        }
        if ($this->subscribed && $now - $this->lastping >= self::PING_INTERVAL) {
            $this->lastping = $now;
            $this->write(self::command(['PING']));
        }
    }

    /**
     * Gọi khi socket đọc được: đọc hết dữ liệu có sẵn và chuyển từng tin cho callback.
     *
     * @param float $now
     */
    public function on_readable(float $now): void {
        if ($this->socket === null) {
            return;
        }
        $chunk = @fread($this->socket, 65536);
        if ($chunk === false || ($chunk === '' && feof($this->socket))) {
            $this->disconnect($now, 'Redis đóng kết nối');
            return;
        }
        $this->buffer .= $chunk;
        try {
            while (($reply = self::parse($this->buffer)) !== null) {
                $this->handle($reply[0], $now);
            }
        } catch (\RuntimeException $e) {
            $this->disconnect($now, 'dữ liệu Redis không hợp lệ: ' . $e->getMessage());
        }
    }

    /**
     * Đóng kết nối (khi tắt máy chủ).
     */
    public function close(): void {
        if ($this->socket !== null) {
            @fclose($this->socket);
            $this->socket = null;
        }
        $this->subscribed = false;
        $this->buffer = '';
    }

    /**
     * Mã hoá một lệnh RESP.
     *
     * @param string[] $args
     * @return string
     */
    public static function command(array $args): string {
        $out = '*' . count($args) . "\r\n";
        foreach ($args as $arg) {
            $arg = (string) $arg;
            $out .= '$' . strlen($arg) . "\r\n" . $arg . "\r\n";
        }
        return $out;
    }

    /**
     * Cắt MỘT giá trị RESP ở đầu bộ đệm.
     *
     * @param string $buffer Phần đã phân tích được cắt khỏi đầu (tham chiếu).
     * @return array|null null nếu chưa đủ dữ liệu; ngược lại [giá trị] (bọc mảng để phân biệt với giá trị null của Redis).
     * @throws \RuntimeException Dữ liệu sai cú pháp hoặc quá lớn.
     */
    public static function parse(string &$buffer): ?array {
        $pos = 0;
        $result = self::parse_value($buffer, $pos, 0);
        if ($result === null) {
            return null;
        }
        $buffer = (string) substr($buffer, $pos);
        return $result;
    }

    /**
     * @param string $buffer
     * @param int $pos Vị trí đọc (tham chiếu, được đẩy tới sau khi đọc xong).
     * @param int $depth
     * @return array|null
     */
    private static function parse_value(string $buffer, int &$pos, int $depth): ?array {
        if ($depth > 4) {
            throw new \RuntimeException('lồng quá sâu');
        }
        $eol = strpos($buffer, "\r\n", $pos);
        if ($eol === false) {
            if (strlen($buffer) - $pos > 64) {
                throw new \RuntimeException('dòng quá dài');
            }
            return null;
        }
        $type = $buffer[$pos] ?? '';
        $line = substr($buffer, $pos + 1, $eol - $pos - 1);
        switch ($type) {
            case '+':
                $pos = $eol + 2;
                return [$line];
            case '-':
                $pos = $eol + 2;
                return [new \RuntimeException($line)];
            case ':':
                $pos = $eol + 2;
                return [(int) $line];
            case '$':
                $len = (int) $line;
                if ($len < 0) {
                    $pos = $eol + 2;
                    return [null];
                }
                if ($len > self::MAX_BULK) {
                    throw new \RuntimeException('tin quá lớn');
                }
                if (strlen($buffer) < $eol + 2 + $len + 2) {
                    return null;
                }
                $value = substr($buffer, $eol + 2, $len);
                $pos = $eol + 2 + $len + 2;
                return [$value];
            case '*':
            case '>': // RESP3 push, tương thích về sau.
                $count = (int) $line;
                if ($count < 0) {
                    $pos = $eol + 2;
                    return [null];
                }
                if ($count > 16) {
                    throw new \RuntimeException('mảng quá dài');
                }
                $cursor = $eol + 2;
                $items = [];
                for ($i = 0; $i < $count; $i++) {
                    $item = self::parse_value($buffer, $cursor, $depth + 1);
                    if ($item === null) {
                        return null;
                    }
                    $items[] = $item[0];
                }
                $pos = $cursor;
                return [$items];
            default:
                throw new \RuntimeException('kiểu RESP lạ');
        }
    }

    /**
     * @param mixed $reply
     * @param float $now
     */
    private function handle($reply, float $now): void {
        if ($reply instanceof \RuntimeException) {
            $this->disconnect($now, 'Redis báo lỗi: ' . $reply->getMessage());
            return;
        }
        if (!is_array($reply) || !isset($reply[0]) || !is_string($reply[0])) {
            return; // +OK của AUTH, +PONG...
        }
        switch (strtolower($reply[0])) {
            case 'subscribe':
                $this->subscribed = true;
                $this->failures = 0;
                $this->log('đã nghe kênh ' . ($reply[1] ?? ''));
                break;
            case 'message':
                if (isset($reply[2]) && is_string($reply[2])) {
                    ($this->onmessage)($reply[2]);
                }
                break;
            default:
                break; // pong, unsubscribe...
        }
    }

    /**
     * @param float $now
     */
    private function connect(float $now): void {
        $host = (string) ($this->config['host'] ?? '127.0.0.1');
        $port = (int) ($this->config['port'] ?? 6379);
        $socket = @stream_socket_client("tcp://$host:$port", $errno, $errstr, 1.0);
        if (!$socket) {
            $this->failed($now, "không nối được Redis $host:$port ($errstr)");
            return;
        }
        stream_set_blocking($socket, false);
        $this->socket = $socket;
        $this->buffer = '';
        $this->subscribed = false;
        $this->lastping = $now;
        $pass = (string) ($this->config['pass'] ?? '');
        $user = (string) ($this->config['user'] ?? '');
        if ($pass !== '') {
            $this->write(self::command($user !== '' && $user !== 'default' ? ['AUTH', $user, $pass] : ['AUTH', $pass]));
        }
        $this->write(self::command(['SUBSCRIBE', $this->channel]));
    }

    /**
     * Gửi một lệnh nhỏ (vài chục byte), chấp nhận gửi dở: lệnh gửi ngay sau khi nối nên luôn lọt bộ đệm của nhân hệ điều hành.
     *
     * @param string $data
     */
    private function write(string $data): void {
        if ($this->socket === null) {
            return;
        }
        if (@fwrite($this->socket, $data) === false) {
            $this->disconnect(microtime(true), 'không ghi được vào Redis');
        }
    }

    /**
     * @param float $now
     * @param string $why
     */
    private function disconnect(float $now, string $why): void {
        $this->close();
        $this->failed($now, $why);
    }

    /**
     * @param float $now
     * @param string $why
     */
    private function failed(float $now, string $why): void {
        $this->failures++;
        $delay = min(self::MAX_BACKOFF, 2 ** min($this->failures - 1, 4));
        $this->nextattempt = $now + $delay;
        $this->log("$why; thử lại sau {$delay}s");
    }

    /**
     * @param string $text
     */
    private function log(string $text): void {
        if ($this->logger) {
            ($this->logger)('redis: ' . $text);
        }
    }
}
