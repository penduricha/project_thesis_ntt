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

/**
 * Bộ quan sát sự kiện: mỗi tin nhắn gửi đi được báo vào Redis (hộp thư + kênh WebSocket) cho người nhận.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\core\event\group_message_sent',
        'callback' => '\local_nttchat\observer::group_message_sent',
    ],
    [
        'eventname' => '\core\event\message_sent',
        'callback' => '\local_nttchat\observer::message_sent',
    ],
    // WebSocket: cắt kết nối khi đăng xuất / khoá / xoá tài khoản.
    [
        'eventname' => '\core\event\user_loggedout',
        'callback' => '\local_nttchat\observer::user_loggedout',
    ],
    [
        'eventname' => '\core\event\user_deleted',
        'callback' => '\local_nttchat\observer::user_disabled',
    ],
    [
        'eventname' => '\core\event\user_updated',
        'callback' => '\local_nttchat\observer::user_disabled',
    ],
    // Phòng chat theo khoá học: thành viên đi theo ghi danh.
    [
        'eventname' => '\core\event\user_enrolment_created',
        'callback' => '\local_nttchat\observer::enrolment_changed',
    ],
    [
        'eventname' => '\core\event\user_enrolment_updated',
        'callback' => '\local_nttchat\observer::enrolment_changed',
    ],
    [
        'eventname' => '\core\event\user_enrolment_deleted',
        'callback' => '\local_nttchat\observer::enrolment_changed',
    ],
    [
        'eventname' => '\core\event\course_updated',
        'callback' => '\local_nttchat\observer::course_updated',
    ],
    [
        'eventname' => '\core\event\course_deleted',
        'callback' => '\local_nttchat\observer::course_deleted',
    ],
];
