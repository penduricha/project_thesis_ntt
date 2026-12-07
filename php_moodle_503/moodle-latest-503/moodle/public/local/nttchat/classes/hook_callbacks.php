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

use core\hook\output\before_footer_html_generation;
use core\url;
use core_user\hook\extend_user_menu;
use local_nttchat\ws\endpoint;

defined('MOODLE_INTERNAL') || die();

/**
 * Hook gắn mã JS nhận tin mới vào mọi trang của người dùng đã đăng nhập.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class hook_callbacks {
    /** @var int Chu kỳ hỏi tin mới mặc định (giây). */
    public const DEFAULT_INTERVAL = 4;

    /**
     * Nạp JS: (1) biểu tượng tin nhắn mở trang chat mới; (2) nhận tin mới theo thời gian thực.
     * Không làm gì nếu: chưa đăng nhập / khách, tắt nhắn tin; riêng (2) còn cần bật realtime và đã cấu hình Redis.
     *
     * Chỉ kiểm tra cấu hình, KHÔNG kết nối Redis ở đây để trang tải không bị chậm khi Redis hỏng.
     *
     * @param before_footer_html_generation $hook
     */
    public static function before_footer_html_generation(before_footer_html_generation $hook): void {
        global $CFG, $PAGE, $USER;
        if (
            during_initial_install() || !isloggedin() || isguestuser() || empty($CFG->messaging)
            || in_array($PAGE->pagelayout, ['embedded', 'frametop', 'popup', 'print'], true)
        ) {
            return;
        }
        // Biểu tượng tin nhắn ở thanh trên mở trang chat mới. Không cần Redis: khi không có WebSocket trang chat tự polling.
        $usechatpage = get_config('local_nttchat', 'chatpageicon') !== '0'
            && has_capability('local/nttchat:creategroup', \context_system::instance());
        $chaturl = $usechatpage ? (new url('/local/nttchat/chat.php'))->out(false) : '';
        if ($usechatpage) {
            $PAGE->requires->js_call_amd('local_nttchat/navicon', 'init', [[
                'url' => $chaturl,
            ]]);
        }
        if (!get_config('local_nttchat', 'realtime') || !redis_store::is_configured()) {
            return;
        }
        $interval = (int) get_config('local_nttchat', 'pollinterval');
        $interval = max(2, min(60, $interval ?: self::DEFAULT_INTERVAL));
        $PAGE->requires->strings_for_js(['newmessagefrom', 'newgroupmessage', 'openchat'], 'local_nttchat');
        $PAGE->requires->js_call_amd('local_nttchat/realtime', 'init', [[
            'interval' => $interval,
            'userid' => (int) $USER->id,
            'ws' => endpoint::is_enabled(),
            'chaturl' => $chaturl,
        ]]);
    }

    /**
     * Thêm mục "Chat" vào menu người dùng (dưới tên ở góc phải thanh trên), mở trang chat toàn màn hình.
     *
     * @param extend_user_menu $hook
     */
    public static function extend_user_menu(extend_user_menu $hook): void {
        global $CFG;
        if (!isloggedin() || isguestuser() || empty($CFG->messaging)) {
            return;
        }
        if (!has_capability('local/nttchat:creategroup', \context_system::instance())) {
            return;
        }
        $url = new url('/local/nttchat/chat.php');
        $title = get_string('chatmenuitem', 'local_nttchat');
        if (method_exists($hook, 'add_menu_item')) {
            // Moodle 5.3 trở lên.
            // Không có icon: các mục khác của menu (Profile, Grades, Calendar...) đều là chữ thuần, một icon riêng làm lệch lề.
            $hook->add_menu_item(new \core_user\output\user_action_menu\link($url, $title));
            return;
        }
        // Moodle 5.0 - 5.2: mục menu là đối tượng đơn giản (cũng không icon).
        $hook->add_navitem((object) [
            'itemtype' => 'link',
            'url' => $url,
            'title' => $title,
            'titleidentifier' => 'chatmenuitem,local_nttchat',
        ]);
    }
}
