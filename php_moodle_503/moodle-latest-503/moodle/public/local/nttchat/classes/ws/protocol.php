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
 * Giao thức WebSocket (RFC 6455) tối thiểu cho máy chủ chat: bắt tay HTTP và mã hoá / giải mã khung dữ liệu.
 *
 * Chỉ gồm các hàm thuần (không đụng socket) nên kiểm thử được riêng. Không hỗ trợ phần mở rộng (permessage-deflate...),
 * nên bit RSV phải bằng 0.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class protocol {
    /** @var string Hằng số cố định của RFC 6455 dùng để tính Sec-WebSocket-Accept. */
    public const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

    public const OP_CONTINUATION = 0x0;
    public const OP_TEXT = 0x1;
    public const OP_BINARY = 0x2;
    public const OP_CLOSE = 0x8;
    public const OP_PING = 0x9;
    public const OP_PONG = 0xA;

    public const CLOSE_NORMAL = 1000;
    public const CLOSE_GOING_AWAY = 1001;
    public const CLOSE_PROTOCOL = 1002;
    public const CLOSE_UNSUPPORTED = 1003;
    public const CLOSE_INVALID_DATA = 1007;
    public const CLOSE_POLICY = 1008;
    public const CLOSE_TOO_BIG = 1009;
    public const CLOSE_INTERNAL = 1011;

    /** @var int Mã đóng riêng của ứng dụng (4000-4999): token sai / hết hạn. */
    public const CLOSE_AUTH = 4401;
    /** @var int Mã đóng riêng: phiên bị thay thế (quá số kết nối cho một người dùng) hoặc đăng xuất. */
    public const CLOSE_REPLACED = 4409;

    /** @var int Kích thước tối đa phần đầu yêu cầu HTTP (byte). */
    public const MAX_HEADER_BYTES = 8192;

    /**
     * Giá trị Sec-WebSocket-Accept cho một Sec-WebSocket-Key.
     *
     * @param string $key
     * @return string
     */
    public static function accept_key(string $key): string {
        return base64_encode(sha1($key . self::GUID, true));
    }

    /**
     * Sec-WebSocket-Key hợp lệ là base64 của đúng 16 byte (RFC 6455 mục 4.1).
     *
     * @param string $key
     * @return bool
     */
    public static function is_valid_key(string $key): bool {
        $raw = base64_decode($key, true);
        return $raw !== false && strlen($raw) === 16 && base64_encode($raw) === $key;
    }

    /**
     * Phân tích phần đầu một yêu cầu HTTP.
     *
     * @param string $buffer Dữ liệu đã nhận.
     * @return array|null null nếu chưa nhận đủ phần đầu (chưa thấy dòng trống). Ngược lại mảng:
     *                    method, path, query, headers (khoá chữ thường), length (số byte phần đầu, gồm dòng trống).
     * @throws protocol_exception Phần đầu quá dài hoặc sai cú pháp.
     */
    public static function parse_request(string $buffer): ?array {
        $end = strpos($buffer, "\r\n\r\n");
        if ($end === false) {
            if (strlen($buffer) > self::MAX_HEADER_BYTES) {
                throw new protocol_exception('request header too large', self::CLOSE_TOO_BIG);
            }
            return null;
        }
        if ($end > self::MAX_HEADER_BYTES) {
            throw new protocol_exception('request header too large', self::CLOSE_TOO_BIG);
        }
        $lines = explode("\r\n", substr($buffer, 0, $end));
        $start = array_shift($lines);
        if (!preg_match('#^([A-Z]{3,10}) (\S+) HTTP/1\.[01]$#', (string) $start, $m)) {
            throw new protocol_exception('malformed request line');
        }
        $headers = [];
        foreach ($lines as $line) {
            $pos = strpos($line, ':');
            if ($pos === false || $pos === 0) {
                throw new protocol_exception('malformed header line');
            }
            $name = strtolower(trim(substr($line, 0, $pos)));
            $value = trim(substr($line, $pos + 1));
            $headers[$name] = isset($headers[$name]) ? $headers[$name] . ', ' . $value : $value;
        }
        $target = $m[2];
        $query = '';
        if (($q = strpos($target, '?')) !== false) {
            $query = substr($target, $q + 1);
            $target = substr($target, 0, $q);
        }
        return [
            'method' => $m[1],
            'path' => $target,
            'query' => $query,
            'headers' => $headers,
            'length' => $end + 4,
        ];
    }

    /**
     * Yêu cầu có phải nâng cấp lên WebSocket hợp lệ không (không kiểm tra Origin / đường dẫn).
     *
     * @param array $request Kết quả {@see parse_request()}.
     * @return string|null Sec-WebSocket-Key nếu hợp lệ, null nếu không phải yêu cầu WebSocket.
     * @throws protocol_exception Là yêu cầu WebSocket nhưng sai (phiên bản, khoá).
     */
    public static function websocket_key(array $request): ?string {
        $h = $request['headers'];
        $upgrade = strtolower($h['upgrade'] ?? '');
        if ($upgrade !== 'websocket') {
            return null;
        }
        $connection = array_map('trim', explode(',', strtolower($h['connection'] ?? '')));
        if ($request['method'] !== 'GET' || !in_array('upgrade', $connection, true)) {
            throw new protocol_exception('bad upgrade request');
        }
        if (($h['sec-websocket-version'] ?? '') !== '13') {
            throw new protocol_exception('unsupported websocket version');
        }
        $key = $h['sec-websocket-key'] ?? '';
        if (!self::is_valid_key($key)) {
            throw new protocol_exception('bad Sec-WebSocket-Key');
        }
        return $key;
    }

    /**
     * Phản hồi 101 Switching Protocols.
     *
     * @param string $key Sec-WebSocket-Key của đối tác.
     * @return string
     */
    public static function handshake_response(string $key): string {
        return "HTTP/1.1 101 Switching Protocols\r\n"
            . "Upgrade: websocket\r\n"
            . "Connection: Upgrade\r\n"
            . 'Sec-WebSocket-Accept: ' . self::accept_key($key) . "\r\n\r\n";
    }

    /**
     * Phản hồi HTTP thường (404, 400, /health...). Luôn đóng kết nối sau khi gửi.
     *
     * @param int $status
     * @param string $body
     * @param string $contenttype
     * @return string
     */
    public static function http_response(int $status, string $body = '', string $contenttype = 'text/plain; charset=utf-8'): string {
        $reasons = [200 => 'OK', 400 => 'Bad Request', 403 => 'Forbidden', 404 => 'Not Found', 426 => 'Upgrade Required',
            431 => 'Request Header Fields Too Large', 503 => 'Service Unavailable'];
        return 'HTTP/1.1 ' . $status . ' ' . ($reasons[$status] ?? 'Error') . "\r\n"
            . 'Content-Type: ' . $contenttype . "\r\n"
            . 'Content-Length: ' . strlen($body) . "\r\n"
            . "Cache-Control: no-store\r\n"
            . "Connection: close\r\n\r\n" . $body;
    }

    /**
     * Mã hoá một khung gửi từ máy chủ (không che mặt nạ, theo RFC 6455 mục 5.1).
     *
     * @param int $opcode
     * @param string $payload
     * @param bool $fin
     * @return string
     */
    public static function encode(int $opcode, string $payload, bool $fin = true): string {
        $len = strlen($payload);
        $first = chr(($fin ? 0x80 : 0x00) | ($opcode & 0x0F));
        if ($len < 126) {
            return $first . chr($len) . $payload;
        }
        if ($len < 65536) {
            return $first . chr(126) . pack('n', $len) . $payload;
        }
        return $first . chr(127) . pack('J', $len) . $payload;
    }

    /**
     * Khung đóng: mã 2 byte + lý do (tối đa 123 byte để khung điều khiển không quá 125 byte).
     *
     * @param int $code
     * @param string $reason
     * @return string
     */
    public static function close_frame(int $code, string $reason = ''): string {
        return self::encode(self::OP_CLOSE, pack('n', $code) . substr($reason, 0, 123));
    }

    /**
     * Mã đóng do đối tác gửi có hợp lệ không (RFC 6455 mục 7.4.1: 1004-1006, 1015 không được gửi qua dây).
     *
     * @param int $code
     * @return bool
     */
    public static function is_valid_close_code(int $code): bool {
        return ($code >= 1000 && $code <= 1003) || ($code >= 1007 && $code <= 1014) || ($code >= 3000 && $code <= 4999);
    }

    /**
     * Cắt MỘT khung hoàn chỉnh ở đầu bộ đệm (dữ liệu client gửi lên bắt buộc có mặt nạ).
     *
     * @param string $buffer Bộ đệm nhận; phần khung đã đọc được cắt khỏi đầu (tham chiếu).
     * @param int $maxpayload Tải tối đa cho một khung (byte).
     * @return array|null null nếu chưa đủ dữ liệu. Ngược lại: fin (bool), opcode (int), payload (string).
     * @throws protocol_exception Khung sai giao thức hoặc quá lớn.
     */
    public static function decode(string &$buffer, int $maxpayload): ?array {
        $available = strlen($buffer);
        if ($available < 2) {
            return null;
        }
        $b0 = ord($buffer[0]);
        $b1 = ord($buffer[1]);
        $fin = ($b0 & 0x80) !== 0;
        $opcode = $b0 & 0x0F;
        $masked = ($b1 & 0x80) !== 0;
        $len = $b1 & 0x7F;

        if (($b0 & 0x70) !== 0) {
            throw new protocol_exception('RSV bits must be 0', self::CLOSE_PROTOCOL);
        }
        if (!in_array($opcode, [0x0, 0x1, 0x2, 0x8, 0x9, 0xA], true)) {
            throw new protocol_exception('unknown opcode', self::CLOSE_PROTOCOL);
        }
        if (!$masked) {
            throw new protocol_exception('client frames must be masked', self::CLOSE_PROTOCOL);
        }
        $offset = 2;
        if ($len === 126) {
            if ($available < 4) {
                return null;
            }
            $len = unpack('n', substr($buffer, 2, 2))[1];
            $offset = 4;
        } else if ($len === 127) {
            if ($available < 10) {
                return null;
            }
            $len = unpack('J', substr($buffer, 2, 8))[1];
            $offset = 10;
            if ($len < 0) { // Bit cao của độ dài 64 bit phải bằng 0.
                throw new protocol_exception('invalid frame length', self::CLOSE_PROTOCOL);
            }
        }
        if ($opcode >= 0x8 && (!$fin || $len > 125)) {
            throw new protocol_exception('invalid control frame', self::CLOSE_PROTOCOL);
        }
        if ($len > $maxpayload) {
            throw new protocol_exception('frame too large', self::CLOSE_TOO_BIG);
        }
        if ($available < $offset + 4 + $len) {
            return null;
        }
        $mask = substr($buffer, $offset, 4);
        $payload = substr($buffer, $offset + 4, $len);
        $buffer = (string) substr($buffer, $offset + 4 + $len);
        if ($len > 0) {
            // Phép ^ trên hai chuỗi cho chuỗi dài bằng chuỗi ngắn hơn: lặp mặt nạ đủ dài rồi XOR một lần (nhanh hơn vòng lặp byte).
            $payload ^= substr(str_repeat($mask, intdiv($len, 4) + 1), 0, $len);
        }
        return ['fin' => $fin, 'opcode' => $opcode, 'payload' => $payload];
    }

    /**
     * Chuỗi có phải UTF-8 hợp lệ không (khung văn bản bắt buộc là UTF-8, nếu không phải đóng với mã 1007).
     *
     * @param string $text
     * @return bool
     */
    public static function is_utf8(string $text): bool {
        return preg_match('//u', $text) === 1;
    }
}
