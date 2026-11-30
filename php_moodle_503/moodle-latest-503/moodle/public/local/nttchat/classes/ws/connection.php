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
 * Trạng thái của một kết nối TCP tới máy chủ WebSocket. Chỉ là túi dữ liệu, mọi logic nằm ở {@see server}.
 *
 * Vòng đời: http (chờ phần đầu HTTP) -> auth (đã bắt tay, chờ tin nhắn xác thực đầu tiên) -> open -> closing.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class connection {
    public const HTTP = 'http';
    public const AUTH = 'auth';
    public const OPEN = 'open';
    public const CLOSING = 'closing';

    /** @var int */
    public int $id;

    /** @var resource */
    public $socket;

    /** @var string Địa chỉ đối tác như thấy ở mức TCP. */
    public string $peer = '';

    /** @var string Địa chỉ người dùng thật (đọc X-Forwarded-For khi đứng sau proxy chạy cùng máy). */
    public string $ip = '';

    /** @var string */
    public string $state = self::HTTP;

    /** @var string Dữ liệu nhận chưa xử lý. */
    public string $in = '';

    /** @var string Dữ liệu chờ gửi (socket không chặn nên có thể gửi dở). */
    public string $out = '';

    /** @var int 0 khi chưa xác thực. */
    public int $userid = 0;

    /** @var string Nhãn phiên đăng nhập (xem token::session_tag). */
    public string $tag = '';

    /** @var float */
    public float $connectedat;

    /** @var float Lần cuối nhận được dữ liệu từ đối tác. */
    public float $lastrx;

    /** @var float|null Hạn chót phải xác thực xong (null khi đã xong). */
    public ?float $deadline = null;

    /** @var float|null Lúc đã gửi PING và đang chờ PONG. */
    public ?float $awaitingpong = null;

    /** @var float|null Hạn chót dọn kết nối đang đóng nếu bộ đệm gửi không cạn. */
    public ?float $closeby = null;

    /** @var int|null Opcode của tin nhắn đang ghép từ nhiều khung. */
    public ?int $fragop = null;

    /** @var string Phần đã ghép của tin nhắn nhiều khung. */
    public string $fragdata = '';

    /** @var int Số tin nhắn ứng dụng nhận trong cửa sổ hiện tại (chống tràn). */
    public int $ratecount = 0;

    /** @var float Đầu cửa sổ đếm. */
    public float $ratewindow = 0.0;

    /**
     * @param int $id
     * @param resource $socket
     * @param string $peer
     * @param float $now
     */
    public function __construct(int $id, $socket, string $peer, float $now) {
        $this->id = $id;
        $this->socket = $socket;
        $this->peer = $peer;
        $this->ip = $peer;
        $this->connectedat = $now;
        $this->lastrx = $now;
        $this->ratewindow = $now;
    }
}
