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

use core_message\api as messageapi;

defined('MOODLE_INTERNAL') || die();

/**
 * Bắt sự kiện tin nhắn mới của lõi và báo vào hộp thư Redis của từng người nhận.
 *
 * Chạy ngay trong request của người gửi, nên mọi lỗi (Redis tắt, mất mạng) đều bị nuốt: gửi tin không bao giờ
 * được thất bại vì Redis.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class observer {
    /** @var int Độ dài tối đa đoạn xem trước tin nhắn. */
    public const PREVIEW_LENGTH = 120;

    /** @var int Tin đã định dạng dài hơn mức này (ký tự) thì không đính kèm vào sự kiện WebSocket. */
    public const MAX_HTML_LENGTH = 3000;

    /**
     * Tin nhắn đơn (1-1): người nhận là relateduserid.
     *
     * @param \core\event\message_sent $event
     */
    public static function message_sent(\core\event\message_sent $event): void {
        $recipient = (int) $event->relateduserid;
        $sender = (int) $event->userid;
        if ($recipient <= 0 || $sender <= 0 || $recipient === $sender) {
            return;
        }
        self::notify([$recipient], [], $sender, (int) $event->objectid, 'user');
    }

    /**
     * Tin nhắn nhóm: mọi thành viên trừ người gửi. Người đã tắt thông báo hội thoại này vẫn nhận sự kiện WebSocket (để
     * khung chat đang mở cập nhật) nhưng KHÔNG có mục trong hộp thư và không hiện thông báo nổi.
     *
     * @param \core\event\group_message_sent $event
     */
    public static function group_message_sent(\core\event\group_message_sent $event): void {
        global $DB;
        $sender = (int) $event->userid;
        $conversationid = (int) $event->other['conversationid'];
        if ($sender <= 0 || $conversationid <= 0 || !redis_store::is_configured()) {
            return;
        }
        $sql = "SELECT m.userid, CASE WHEN a.id IS NULL THEN 0 ELSE 1 END AS muted
                  FROM {message_conversation_members} m
             LEFT JOIN {message_conversation_actions} a
                    ON a.conversationid = m.conversationid AND a.userid = m.userid AND a.action = :muted
                 WHERE m.conversationid = :conversationid AND m.userid <> :sender";
        $loud = [];
        $silent = [];
        foreach ($DB->get_records_sql($sql, [
            'muted' => messageapi::CONVERSATION_ACTION_MUTED,
            'conversationid' => $conversationid,
            'sender' => $sender,
        ]) as $member) {
            if ($member->muted) {
                $silent[] = (int) $member->userid;
            } else {
                $loud[] = (int) $member->userid;
            }
        }
        self::notify($loud, $silent, $sender, (int) $event->objectid, 'group');
    }

    /**
     * Người dùng đăng xuất: cắt kết nối WebSocket của đúng phiên đó (các phiên khác của họ giữ nguyên).
     *
     * @param \core\event\user_loggedout $event
     */
    public static function user_loggedout(\core\event\user_loggedout $event): void {
        $sessionid = (string) ($event->other['sessionid'] ?? '');
        if ($sessionid === '' || !redis_store::is_configured()) {
            return;
        }
        try {
            $store = redis_store::instance();
            if ($store) {
                $store->publish_kick((int) $event->objectid, ws\token::session_tag($sessionid));
            }
        } catch (\Throwable $e) {
            debugging('local_nttchat: không cắt được kết nối WebSocket: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    /**
     * Tài khoản bị khoá hoặc bị xoá: cắt mọi kết nối WebSocket của họ ngay (không đợi hết tuổi thọ kết nối).
     *
     * @param \core\event\base $event user_deleted | user_updated
     */
    public static function user_disabled(\core\event\base $event): void {
        global $DB;
        $userid = (int) $event->objectid;
        if ($userid <= 0 || !redis_store::is_configured()) {
            return;
        }
        try {
            if ($event instanceof \core\event\user_updated && !$DB->get_field('user', 'suspended', ['id' => $userid])) {
                return; // Chỉ là sửa hồ sơ bình thường.
            }
            $store = redis_store::instance();
            if ($store) {
                $store->publish_kick($userid);
            }
        } catch (\Throwable $e) {
            debugging('local_nttchat: không cắt được kết nối WebSocket: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    // -----------------------------------------------------------------------------------------------
    // Phòng chat tự động theo khoá học (xem course_room_service). Mọi lỗi đều bị nuốt: ghi danh, sửa hay xoá
    // khoá học không bao giờ được thất bại vì chat.
    // -----------------------------------------------------------------------------------------------

    /**
     * Ghi danh được tạo / đổi (tạm ngưng, hết hạn...) / xoá: đưa người đó vào hoặc ra khỏi phòng khoá học.
     *
     * @param \core\event\base $event user_enrolment_created | user_enrolment_updated | user_enrolment_deleted
     */
    public static function enrolment_changed(\core\event\base $event): void {
        try {
            course_room_service::sync_user((int) $event->courseid, (int) $event->relateduserid);
        } catch (\Throwable $e) {
            debugging('local_nttchat: không cập nhật được phòng khoá học: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    /**
     * Khoá học được sửa: đổi tên phòng theo tên mới.
     *
     * @param \core\event\course_updated $event
     */
    public static function course_updated(\core\event\course_updated $event): void {
        try {
            course_room_service::rename_room((int) $event->courseid);
        } catch (\Throwable $e) {
            debugging('local_nttchat: không đổi được tên phòng khoá học: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    /**
     * Khoá học bị xoá: xoá phòng và tin nhắn của phòng (không để hội thoại mồ côi).
     *
     * @param \core\event\course_deleted $event
     */
    public static function course_deleted(\core\event\course_deleted $event): void {
        try {
            course_room_service::delete_room((int) $event->objectid, (int) $event->contextid);
        } catch (\Throwable $e) {
            debugging('local_nttchat: không xoá được phòng khoá học: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    /**
     * Báo tin mới: ghi vào hộp thư Redis (để bù tin lỡ và để polling dự phòng hoạt động) và phát qua kênh WebSocket.
     *
     * @param int[] $recipients Người nhận bình thường: có mục trong hộp thư, hiện thông báo nổi.
     * @param int[] $silent Người nhận đã tắt thông báo: chỉ nhận sự kiện WebSocket (cờ silent).
     * @param int $sender Người gửi: cũng nhận sự kiện (cờ mine) để các tab / thiết bị khác của họ tự cập nhật.
     * @param int $messageid
     * @param string $type 'user' (chat đơn) hoặc 'group' (chat nhóm).
     */
    protected static function notify(array $recipients, array $silent, int $sender, int $messageid, string $type): void {
        global $CFG, $DB;
        if (!redis_store::is_configured() || !get_config('local_nttchat', 'realtime')) {
            return;
        }
        try {
            $store = redis_store::instance();
            if (!$store) {
                return;
            }
            $message = $DB->get_record(
                'messages',
                ['id' => $messageid],
                'id, useridfrom, conversationid, fullmessage, fullmessageformat, fullmessagehtml, smallmessage, timecreated'
            );
            if (!$message) {
                return;
            }
            $from = $DB->get_record('user', ['id' => $message->useridfrom], implode(',', \core_user\fields::get_name_fields()) . ',id');
            $groupname = '';
            if ($type === 'group') {
                $groupname = (string) $DB->get_field('message_conversations', 'name', ['id' => $message->conversationid]);
            }
            $text = $message->smallmessage !== null && $message->smallmessage !== '' ? $message->smallmessage : $message->fullmessage;
            $text = trim(preg_replace('/\s+/u', ' ', strip_tags((string) $text)));
            $fields = [
                'type' => $type,
                'cid' => (int) $message->conversationid,
                'mid' => (int) $message->id,
                'from' => (int) $message->useridfrom,
                'fromname' => $from ? fullname($from) : '',
                'group' => $groupname,
                'text' => \core_text::substr($text, 0, self::PREVIEW_LENGTH),
                'time' => (int) $message->timecreated,
            ];
            // Nội dung đã định dạng giống hệt ngăn kéo tin nhắn của lõi (liên kết, xuống dòng...), để trang chat dựng bong bóng
            // ngay mà không phải gọi thêm AJAX. Tin quá dài thì bỏ qua: trang chat tự tải lại tin đó.
            $html = '';
            try {
                require_once($CFG->dirroot . '/message/lib.php');
                $html = (string) message_format_message_text($message);
            } catch (\Throwable $e) {
                $html = '';
            }
            if (\core_text::strlen($html) > self::MAX_HTML_LENGTH) {
                $html = '';
            }
            $event = [
                't' => 'message',
                'type' => $fields['type'],
                'cid' => $fields['cid'],
                'mid' => $fields['mid'],
                'from' => $fields['from'],
                'fromname' => $fields['fromname'],
                'group' => $fields['group'],
                'text' => $fields['text'],
                'html' => $html,
                'time' => $fields['time'],
            ];
            foreach ($recipients as $userid) {
                $id = $store->push($userid, $fields);
                // Mỗi người một sự kiện vì id mục trong hộp thư khác nhau (trình duyệt dùng id này để bù tin lỡ).
                $store->publish([$userid], $event + ['id' => (string) $id]);
            }
            if ($silent) {
                $store->publish($silent, $event + ['silent' => true]);
            }
            if ($sender > 0) {
                $store->publish([$sender], $event + ['mine' => true]);
            }
        } catch (\Throwable $e) {
            debugging('local_nttchat: không báo được tin mới: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }
}
