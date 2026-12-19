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
 * Trang chat toàn màn hình kiểu ứng dụng nhắn tin: danh sách hội thoại bên trái, khung chat bên phải.
 *
 * Dữ liệu và quyền do core_message lo (cùng bảng tin nhắn với ngăn kéo tin nhắn của Moodle); trang này chỉ là giao diện
 * khác, cập nhật tức thì qua WebSocket khi máy chủ chạy (xem cli/ws_server.php), không thì tự làm mới vài giây một lần.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

require_login(null, false);

$context = context_system::instance();
require_capability('local/nttchat:creategroup', $context);

$conversationid = optional_param('id', 0, PARAM_INT);

$PAGE->set_context($context);
$PAGE->set_url(new moodle_url('/local/nttchat/chat.php', $conversationid ? ['id' => $conversationid] : []));
$PAGE->set_pagelayout('base');
$PAGE->set_title(get_string('chatpagetitle', 'local_nttchat'));
$PAGE->set_heading(get_string('chatpagetitle', 'local_nttchat'));
$PAGE->add_body_class('nttchat-app-page');

echo $OUTPUT->header();

if (empty($CFG->messaging)) {
    echo $OUTPUT->notification(get_string('messagingdisabled', 'local_nttchat'), \core\output\notification::NOTIFY_WARNING);
} else {
    // Chuỗi giao diện nạp sẵn vào M.str để React không phải hỏi máy chủ (danh sách khớp js/esm/src/strings.ts; thiếu khoá
    // nào thì giao diện tự hỏi riêng khoá đó).
    $PAGE->requires->strings_for_js([
        'add', 'cancel', 'chatback', 'chatdelayed', 'chatdetails', 'chatemptytext', 'chatemptytitle', 'chatgroupdetails',
        'chatjumplatest', 'chatlive', 'chatloaderror', 'chatloadolder', 'chatmanagegroups', 'chatnewchat', 'chatnewgroup',
        'chatnoconversations', 'chatnomatches', 'chatnomessages', 'chatonline', 'chatpagetitle', 'chatpicker',
        'chatpickerempty', 'chatplaceholder', 'chatpolling', 'chatreconnecting', 'chatretry', 'chatsearchplaceholder',
        'chatsend', 'chatsendfailed', 'chatsendnotallowed', 'chatsendreason', 'chatstartchat', 'chattabsall', 'chattabsdirect',
        'chattabsgroups', 'chattoday', 'chattyping', 'chattypingmany', 'chatunknownsenderror', 'chatyesterday', 'chatyou',
        'courseroom', 'courseroomreadonly', 'creategroup', 'deleteconfirm', 'deletegroup', 'groupname', 'groupnameplaceholder',
        'leaveconfirm', 'leavegroup', 'membercount', 'members', 'newgroup', 'nosearchresults', 'owner', 'remove',
        'removeconfirm', 'save', 'searchmembers',
    ], 'local_nttchat');
    // Giao diện do React dựng (js/esm/src/chat/ChatPage.tsx); Moodle tự gắn component và truyền props này.
    $chatprops = json_encode([
        'userid' => (int) $USER->id,
        'open' => $conversationid,
        'ws' => \local_nttchat\ws\endpoint::is_enabled(),
        'lang' => str_replace('_', '-', current_language()),
        'groupsurl' => (new moodle_url('/local/nttchat/index.php'))->out(false),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    echo $OUTPUT->render_from_template('local_nttchat/chat', ['chatprops' => $chatprops]);
}

echo $OUTPUT->footer();
