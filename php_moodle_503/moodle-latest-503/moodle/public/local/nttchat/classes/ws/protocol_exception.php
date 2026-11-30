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
 * Đối tác gửi dữ liệu sai giao thức WebSocket / HTTP. Mang theo mã đóng (RFC 6455 mục 7.4) để máy chủ đóng kết nối đúng cách.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class protocol_exception extends \Exception {
    /** @var int Mã đóng WebSocket (1002 lỗi giao thức, 1007 dữ liệu sai, 1009 quá lớn...). */
    public int $closecode;

    /**
     * @param string $message Lý do (ghi nhật ký, không gửi nguyên văn cho đối tác).
     * @param int $closecode Mã đóng WebSocket.
     */
    public function __construct(string $message, int $closecode = protocol::CLOSE_PROTOCOL) {
        parent::__construct($message);
        $this->closecode = $closecode;
    }
}
