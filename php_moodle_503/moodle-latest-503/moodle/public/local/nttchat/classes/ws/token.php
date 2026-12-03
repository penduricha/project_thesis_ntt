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
 * Vé vào cổng WebSocket: chuỗi ngắn hạn, ký HMAC-SHA256, do Moodle cấp cho người đã đăng nhập.
 *
 * Máy chủ WebSocket không đọc phiên đăng nhập Moodle (PHP-FPM giữ phiên, còn máy chủ này là tiến trình riêng chạy lâu).
 * Thay vào đó trình duyệt xin vé qua AJAX (có phiên + sesskey) rồi đưa vé cho máy chủ WebSocket ở tin nhắn đầu tiên.
 * Máy chủ chỉ cần biết khoá bí mật dùng chung để kiểm tra chữ ký; vé chứa sẵn id người dùng nên không cần truy vấn gì thêm.
 *
 * Dạng vé: base64url(JSON) . '.' . base64url(HMAC-SHA256(phần JSON, khoá)).
 *   u = id người dùng, n = họ tên (để báo "đang nhập..."), s = nhãn phiên (để đăng xuất cắt đúng kết nối của phiên đó),
 *   e = hết hạn (giây Unix), j = mã dùng một lần (máy chủ nhớ để vé không dùng lại được).
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class token {
    /** @var int Thời gian sống mặc định của vé (giây). Chỉ cần đủ để trình duyệt mở kết nối. */
    public const DEFAULT_TTL = 60;

    /** @var int Vé có hạn xa hơn mức này (giây) bị từ chối, phòng khi khoá bị lộ rồi ký vé dài hạn. */
    public const MAX_TTL = 600;

    /**
     * Khoá bí mật dùng chung giữa Moodle và máy chủ WebSocket (lưu trong cấu hình plugin, tự sinh nếu chưa có).
     *
     * @return string
     */
    public static function secret(): string {
        $secret = (string) get_config('local_nttchat', 'wssecret');
        if (strlen($secret) < 32) {
            $secret = bin2hex(random_bytes(32));
            set_config('wssecret', $secret, 'local_nttchat');
        }
        return $secret;
    }

    /**
     * Nhãn ngắn của một phiên đăng nhập (không lộ id phiên thật).
     *
     * @param string $sessionid
     * @return string
     */
    public static function session_tag(string $sessionid): string {
        return substr(hash('sha256', $sessionid), 0, 16);
    }

    /**
     * Cấp vé.
     *
     * @param int $userid
     * @param string $fullname
     * @param string $sessionid Id phiên PHP hiện tại.
     * @param string $secret
     * @param int $ttl Thời gian sống (giây).
     * @param int|null $now Thời điểm hiện tại (để kiểm thử).
     * @return array ['token' => string, 'expires' => int]
     */
    public static function issue(
        int $userid,
        string $fullname,
        string $sessionid,
        string $secret,
        int $ttl = self::DEFAULT_TTL,
        ?int $now = null
    ): array {
        $now ??= time();
        $expires = $now + max(5, min(self::MAX_TTL, $ttl));
        $payload = json_encode([
            'u' => $userid,
            'n' => $fullname,
            's' => self::session_tag($sessionid),
            'e' => $expires,
            'j' => bin2hex(random_bytes(8)),
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $body = self::b64url($payload);
        return ['token' => $body . '.' . self::b64url(hash_hmac('sha256', $body, $secret, true)), 'expires' => $expires];
    }

    /**
     * Kiểm tra vé: đúng định dạng, chữ ký khớp, chưa hết hạn, không có hạn quá xa.
     *
     * Không kiểm tra "dùng một lần": server tiêu thụ vé trong Redis sau bước xác minh này.
     *
     * @param string $token
     * @param string $secret
     * @param int|null $now
     * @return array|null Nội dung vé (u, n, s, e, j) hoặc null nếu không hợp lệ.
     */
    public static function verify(string $token, string $secret, ?int $now = null): ?array {
        $now ??= time();
        if (strlen($token) > 2048 || substr_count($token, '.') !== 1) {
            return null;
        }
        [$body, $signature] = explode('.', $token, 2);
        $expected = self::b64url(hash_hmac('sha256', $body, $secret, true));
        if (!hash_equals($expected, $signature)) {
            return null;
        }
        $json = self::b64url_decode($body);
        $data = $json === null ? null : json_decode($json, true);
        if (
            !is_array($data) || !isset($data['u'], $data['e'], $data['j'], $data['s'])
            || !is_int($data['u']) || $data['u'] <= 0 || !is_int($data['e']) || !is_string($data['j']) || !is_string($data['s'])
        ) {
            return null;
        }
        if ($data['e'] < $now || $data['e'] > $now + self::MAX_TTL) {
            return null;
        }
        $data['n'] = isset($data['n']) && is_string($data['n']) ? $data['n'] : '';
        return $data;
    }

    /**
     * @param string $raw
     * @return string
     */
    private static function b64url(string $raw): string {
        return rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    }

    /**
     * @param string $text
     * @return string|null null nếu không phải base64url hợp lệ.
     */
    private static function b64url_decode(string $text): ?string {
        if ($text === '' || preg_match('/^[A-Za-z0-9_-]+$/', $text) !== 1) {
            return null;
        }
        $raw = base64_decode(strtr($text, '-_', '+/'), true);
        return $raw === false ? null : $raw;
    }
}
