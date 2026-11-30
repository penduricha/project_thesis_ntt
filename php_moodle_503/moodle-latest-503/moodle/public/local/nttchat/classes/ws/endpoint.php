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
 * Địa chỉ và trạng thái máy chủ WebSocket nhìn từ phía Moodle.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class endpoint {
    /** @var int Cổng mặc định của máy chủ WebSocket. */
    public const DEFAULT_PORT = 8081;

    /**
     * WebSocket đã bật chưa (cấu hình, không kiểm tra máy chủ có đang chạy không).
     *
     * @return bool
     */
    public static function is_enabled(): bool {
        return (bool) get_config('local_nttchat', 'realtime')
            && (bool) get_config('local_nttchat', 'wsenabled')
            && \local_nttchat\redis_store::is_configured();
    }

    /**
     * Địa chỉ trình duyệt dùng để nối vào. Quản trị đặt "wsurl" khi đứng sau proxy (vd. wss://lms.example.com/nttchat-ws);
     * để trống thì tự suy ra từ wwwroot: cùng tên máy, cổng wsport, ws:// hoặc wss:// theo http / https.
     *
     * @return string
     */
    public static function public_url(): string {
        global $CFG;
        $configured = trim((string) get_config('local_nttchat', 'wsurl'));
        if ($configured !== '' && preg_match('#^wss?://#i', $configured)) {
            return $configured;
        }
        $parts = parse_url($CFG->wwwroot);
        $secure = ($parts['scheme'] ?? 'http') === 'https';
        $port = (int) (get_config('local_nttchat', 'wsport') ?: self::DEFAULT_PORT);
        return ($secure ? 'wss' : 'ws') . '://' . ($parts['host'] ?? 'localhost') . ':' . $port;
    }

    /**
     * Hỏi /health của máy chủ WebSocket (chỉ từ chính máy chạy Moodle, qua cổng loopback).
     *
     * @return array|null Số liệu (ok, redis, connections, users, uptime) hoặc null nếu không phản hồi.
     */
    public static function health(): ?array {
        $port = (int) (get_config('local_nttchat', 'wsport') ?: self::DEFAULT_PORT);
        $socket = @stream_socket_client("tcp://127.0.0.1:$port", $errno, $errstr, 0.4);
        if (!$socket) {
            return null;
        }
        stream_set_timeout($socket, 1);
        fwrite($socket, "GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
        $response = '';
        while (!feof($socket) && strlen($response) < 4096) {
            $chunk = fread($socket, 1024);
            if ($chunk === false || $chunk === '') {
                break;
            }
            $response .= $chunk;
        }
        fclose($socket);
        $body = strpos($response, "\r\n\r\n") !== false ? substr($response, strpos($response, "\r\n\r\n") + 4) : '';
        $data = json_decode($body, true);
        return is_array($data) && !empty($data['ok']) ? $data : null;
    }
}
