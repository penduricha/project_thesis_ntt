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

namespace local_nttchat;

defined('MOODLE_INTERNAL') || die();

/**
 * Hộp thư báo tin mới trên Redis: mỗi người dùng một Redis Stream ngắn hạn.
 *
 * Tin nhắn thật luôn nằm trong MariaDB do core_message quản lý. Redis chỉ giữ "thông báo có tin mới"
 * (ai gửi, đoạn xem trước, id hội thoại) tối đa {@see self::MAXLEN} mục và {@see self::TTL} giây để trình duyệt hỏi
 * nhanh mà không phải truy vấn MariaDB. Redis hỏng hoặc chưa cấu hình thì mọi hàm ở đây trả rỗng, không ném lỗi,
 * chat vẫn chạy bình thường bằng cơ chế nạp định kỳ của lõi.
 *
 * Cấu hình đặt trong config.php (KHÔNG commit, vì có mật khẩu):
 *
 *   $CFG->local_nttchat_redis = [
 *       'host' => '127.0.0.1', 'port' => 6379,
 *       'user' => 'default', 'pass' => '...',   // user để trống nếu Redis chỉ dùng requirepass
 *       'db' => 3, 'prefix' => 'nttchat:', 'timeout' => 0.3,
 *   ];
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class redis_store {
    /** @var int Số mục tối đa giữ trong stream của mỗi người dùng. */
    public const MAXLEN = 100;

    /** @var int Thời gian sống của stream (giây) tính từ lần ghi cuối: 1 ngày. */
    public const TTL = 86400;

    /** @var self|null Kết nối dùng chung trong một request. */
    private static ?self $instance = null;

    /** @var bool Đã thử kết nối và thất bại trong request này (khỏi thử lại, tránh chờ timeout nhiều lần). */
    private static bool $failed = false;

    /** @var object Kết nối Redis (ext-redis \Redis hoặc pure-PHP redis_resp_client). */
    private object $redis;

    /** @var string */
    private string $prefix;

    /**
     * Đã khai báo cấu hình Redis chưa (không kết nối, nên gọi được ở mọi trang mà không tốn thời gian).
     *
     * @return bool
     */
    public static function is_configured(): bool {
        global $CFG;
        return !empty($CFG->local_nttchat_redis['host']);
    }

    /**
     * Kết nối dùng chung, hoặc null nếu chưa cấu hình / Redis không dùng được.
     *
     * @return self|null
     */
    public static function instance(): ?self {
        global $CFG;
        if (self::$instance !== null) {
            return self::$instance;
        }
        if (self::$failed || !self::is_configured()) {
            return null;
        }
        $config = $CFG->local_nttchat_redis;
        try {
            $useext = class_exists(\Redis::class);
            if (!$useext && !class_exists(redis_resp_client::class, false)) {
                require_once(__DIR__ . '/redis_resp_client.php');
            }
            $redis = $useext ? new \Redis() : new redis_resp_client();
            $redis->connect(
                (string) $config['host'],
                (int) ($config['port'] ?? 6379),
                (float) ($config['timeout'] ?? 0.3)
            );
            $user = (string) ($config['user'] ?? '');
            $pass = (string) ($config['pass'] ?? '');
            if ($pass !== '') {
                // Redis 6+ có ACL: user khác "default" phải gửi cả tên. "default" + mật khẩu tương đương requirepass.
                $redis->auth($user !== '' && $user !== 'default' ? [$user, $pass] : $pass);
            }
            $redis->select((int) ($config['db'] ?? 0));
            $timeoutopt = $useext && defined('\Redis::OPT_READ_TIMEOUT')
                ? \Redis::OPT_READ_TIMEOUT
                : redis_resp_client::OPT_READ_TIMEOUT;
            $redis->setOption($timeoutopt, (float) ($config['timeout'] ?? 0.3) * 4);
            self::$instance = new self($redis, (string) ($config['prefix'] ?? 'nttchat:'));
        } catch (\Throwable $e) {
            self::$failed = true;
            log::warning('could not connect to Redis', $e);
            return null;
        }
        return self::$instance;
    }

    /**
     * Bỏ kết nối đang giữ (dùng khi kiểm thử hoặc sau khi đổi cấu hình).
     */
    public static function reset(): void {
        self::$instance = null;
        self::$failed = false;
    }

    /**
     * @param object $redis
     * @param string $prefix
     */
    private function __construct(object $redis, string $prefix) {
        $this->redis = $redis;
        $this->prefix = $prefix;
    }

    /**
     * Khoá stream của một người dùng.
     *
     * @param int $userid
     * @return string
     */
    private function key(int $userid): string {
        return $this->prefix . 'inbox:' . $userid;
    }

    /**
     * Cộng 1 vào phần thứ tự của id stream, để đọc "sau id này" mà Redis cũ (< 6.2) cũng hiểu.
     *
     * @param string $id Dạng "mili-giây-thứ tự".
     * @return string
     */
    private static function after(string $id): string {
        if (!preg_match('/^(\d+)-(\d+)$/', $id, $m)) {
            return '0-0';
        }
        return $m[1] . '-' . ((int) $m[2] + 1);
    }

    /**
     * Ghi vé được cấp vào kho chung. Chỉ lưu hash, không lưu bearer token.
     * Nếu Redis lỗi hoặc khoá đã tồn tại, không cấp vé cho client.
     *
     * @param string $ticket Vé đã ký.
     * @param int $expires Thời điểm hết hạn theo đồng hồ Moodle.
     * @return bool
     */
    public function register_ws_ticket(string $ticket, int $expires): bool {
        $ttl = $expires - time() + 1;
        if ($ttl < 1 || $ttl > ws\token::MAX_TTL + 1) {
            return false;
        }
        try {
            return (bool) $this->redis->set($this->prefix . 'ws:ticket:' . hash('sha256', $ticket), '1',
                ['nx', 'ex' => $ttl]);
        } catch (\Throwable $e) {
            log::warning('could not register a WebSocket ticket in Redis', $e);
            return false;
        }
    }

    /**
     * Tiêu thụ atomic một vé đã được ký và đăng ký. Redis lỗi/không có khoá đều từ chối.
     * Một bản sao snapshot/replica cũ của Redis có thể hồi sinh khoá đã tiêu thụ;
     * do đó rollout/failover phải tuân thủ quy trình được kiểm chứng.
     *
     * @param string $ticket Vé nguyên gốc (không ghi log).
     * @return bool
     */
    public function consume_ws_ticket(string $ticket): bool {
        try {
            return $this->redis->eval("if redis.call('GET', KEYS[1]) == '1' then " .
                "redis.call('DEL', KEYS[1]); return 1 else return 0 end",
                [$this->prefix . 'ws:ticket:' . hash('sha256', $ticket)], 1) === 1;
        } catch (\Throwable $e) {
            log::warning('could not consume a WebSocket ticket in Redis', $e);
            return false;
        }
    }

    /**
     * Ghi một thông báo vào hộp thư của người dùng.
     *
     * @param int $userid Người nhận.
     * @param string[] $fields Chỉ chuỗi (Redis Stream không có kiểu khác).
     * @return string|null Id mục vừa ghi, null nếu Redis lỗi.
     */
    public function push(int $userid, array $fields): ?string {
        try {
            $key = $this->key($userid);
            $id = $this->redis->xAdd($key, '*', array_map('strval', $fields), self::MAXLEN, true);
            $this->redis->expire($key, self::TTL);
            return $id ?: null;
        } catch (\Throwable $e) {
            log::warning('could not write to the Redis inbox', $e);
            return null;
        }
    }

    /**
     * Ghi hộp thư Redis Stream và phát sự kiện WebSocket theo lô (pipeline) cho nhiều người nhận.
     *
     * Giảm từ N*3 round-trip mạng xuống 1-2 lần truyền batch cho các phòng chat khoá học đông thành viên.
     *
     * @param int[] $userids Danh sách người nhận.
     * @param string[] $fields Trường lưu vào Redis Stream.
     * @param array $event Sự kiện cơ bản (sẽ gắn thêm 'id' tương ứng từng stream).
     */
    public function push_and_publish_batch(array $userids, array $fields, array $event): void {
        $userids = array_values(array_unique(array_filter(array_map('intval', $userids), static fn (int $id): bool => $id > 0)));
        if (!$userids) {
            return;
        }
        $strfields = array_map('strval', $fields);
        $pipelinemode = defined('\Redis::PIPELINE') ? \Redis::PIPELINE : redis_resp_client::PIPELINE;
        if (!method_exists($this->redis, 'multi') || !method_exists($this->redis, 'exec')) {
            foreach ($userids as $userid) {
                $id = $this->push($userid, $strfields);
                $this->publish([$userid], $event + ['id' => (string) $id]);
            }
            return;
        }
        try {
            // Bước 1: pipeline toàn bộ XADD + EXPIRE để nhận lại stream id cho từng người dùng.
            $pipe = $this->redis->multi($pipelinemode);
            foreach ($userids as $userid) {
                $key = $this->key($userid);
                $pipe->xAdd($key, '*', $strfields, self::MAXLEN, true);
                $pipe->expire($key, self::TTL);
            }
            $replies = $pipe->exec();
            if (!is_array($replies)) {
                return;
            }
            // Bước 2: pipeline toàn bộ PUBLISH tương ứng từng id đã ghi.
            $pubpipe = $this->redis->multi($pipelinemode);
            $channel = $this->ws_channel();
            $queued = 0;
            foreach ($userids as $i => $userid) {
                $streamid = $replies[$i * 2] ?? null;
                $payload = json_encode(
                    ['to' => [$userid], 'msg' => json_encode(
                        $event + ['id' => is_string($streamid) ? $streamid : ''],
                        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
                    )],
                    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
                );
                $pubpipe->publish($channel, $payload);
                $queued++;
            }
            if ($queued > 0) {
                $pubpipe->exec();
            }
        } catch (\Throwable $e) {
            if ($this->redis instanceof redis_resp_client) {
                $this->redis->discard();
            }
            log::warning('could not write the batch of Redis inbox entries and events', $e);
        }
    }

    /**
     * Id mục mới nhất, hoặc '0-0' nếu hộp thư trống.
     *
     * @param int $userid
     * @return string|null null nếu Redis lỗi.
     */
    public function latest_id(int $userid): ?string {
        try {
            $rows = $this->redis->xRevRange($this->key($userid), '+', '-', 1);
            return $rows ? (string) array_key_first($rows) : '0-0';
        } catch (\Throwable $e) {
            log::warning('could not read the latest Redis inbox id', $e);
            return null;
        }
    }

    /**
     * Hộp thư của người dùng có mục nào không (dùng cho xuất / xoá dữ liệu cá nhân).
     *
     * @param int $userid
     * @return bool false nếu hộp thư trống hoặc Redis lỗi.
     */
    public function has_inbox(int $userid): bool {
        $latest = $this->latest_id($userid);
        return $latest !== null && $latest !== '0-0';
    }

    /**
     * Xoá toàn bộ hộp thư Redis của một người dùng (yêu cầu xoá dữ liệu cá nhân).
     *
     * Dùng EVAL thay vì DEL để chạy giống nhau trên cả ext-redis lẫn redis_resp_client.
     *
     * @param int $userid
     * @return bool false nếu Redis lỗi.
     */
    public function delete_inbox(int $userid): bool {
        try {
            $this->redis->eval("return redis.call('DEL', KEYS[1])", [$this->key($userid)], 1);
            return true;
        } catch (\Throwable $e) {
            log::warning('could not delete a Redis inbox', $e);
            return false;
        }
    }

    /**
     * Các mục có id lớn hơn $afterid, cũ trước.
     *
     * @param int $userid
     * @param string $afterid
     * @param int $count
     * @return array[]|null Mỗi phần tử: ['id' => ..., 'fields' => [...]]; null nếu Redis lỗi.
     */
    public function read(int $userid, string $afterid, int $count = 50): ?array {
        try {
            $rows = $this->redis->xRange($this->key($userid), self::after($afterid), '+', $count);
        } catch (\Throwable $e) {
            log::warning('could not read the Redis inbox', $e);
            return null;
        }
        $result = [];
        foreach ($rows ?: [] as $id => $fields) {
            $result[] = ['id' => (string) $id, 'fields' => $fields];
        }
        return $result;
    }

    /**
     * Gửi lệnh PING để kiểm tra kết nối (dùng ở trang cài đặt và CLI).
     *
     * @return bool
     */
    public function ping(): bool {
        try {
            $reply = $this->redis->ping();
            return $reply === true || (is_string($reply) && stripos($reply, 'PONG') !== false) || $reply === '+PONG';
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Tên kênh pub/sub mà máy chủ WebSocket đang nghe.
     *
     * @return string
     */
    public function ws_channel(): string {
        return $this->prefix . 'ws';
    }

    /**
     * Phát một sự kiện cho máy chủ WebSocket để đẩy xuống trình duyệt của những người nhận (mọi tab / thiết bị của họ).
     *
     * Pub/sub không lưu tin: nếu máy chủ WebSocket tắt thì tin mất. Không sao, vì tin thật nằm ở MariaDB và trình duyệt
     * bù lại bằng hộp thư (get_updates) khi nối lại.
     *
     * @param int[] $userids Người nhận.
     * @param array $event Nội dung gửi nguyên văn cho trình duyệt (phải có khoá 't' là loại sự kiện).
     * @return bool Đã phát (không nghĩa là có ai đang nghe).
     */
    public function publish(array $userids, array $event): bool {
        $userids = array_values(array_unique(array_map('intval', $userids)));
        if (!$userids) {
            return false;
        }
        try {
            $payload = json_encode(
                ['to' => $userids, 'msg' => json_encode($event, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)],
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
            );
            $this->redis->publish($this->ws_channel(), $payload);
            return true;
        } catch (\Throwable $e) {
            log::warning('could not publish an event to Redis', $e);
            return false;
        }
    }

    /**
     * Lệnh điều khiển cho máy chủ WebSocket: cắt kết nối của một người dùng (đăng xuất, bị khoá, bị xoá).
     *
     * @param int $userid
     * @param string|null $sessiontag Chỉ cắt phiên này (token::session_tag); null = mọi phiên.
     * @return bool
     */
    public function publish_kick(int $userid, ?string $sessiontag = null): bool {
        try {
            $this->redis->publish(
                $this->ws_channel(),
                json_encode(['ctl' => 'kick', 'u' => $userid, 's' => $sessiontag], JSON_THROW_ON_ERROR)
            );
            return true;
        } catch (\Throwable $e) {
            log::warning('could not send the disconnect command to the WebSocket server', $e);
            return false;
        }
    }

    /**
     * Chống lặp: true nếu khoá này CHƯA được đặt trong $seconds giây qua (và đặt nó ngay), false nếu đã có.
     *
     * Dùng cho "đang gõ" để một người gõ nhanh không tạo hàng chục request mỗi giây.
     *
     * @param string $name
     * @param int $seconds
     * @return bool Redis lỗi thì trả true (cứ cho qua, đằng nào cũng chỉ là thông báo phụ).
     */
    public function once_within(string $name, int $seconds): bool {
        try {
            return (bool) $this->redis->set($this->prefix . 'throttle:' . $name, '1', ['nx', 'ex' => max(1, $seconds)]);
        } catch (\Throwable $e) {
            log::warning('could not set a Redis throttle key', $e);
            return true;
        }
    }
}
