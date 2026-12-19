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
 * Nâng cấp local_nttchat.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_nttchat_upgrade($oldversion) {
    if ($oldversion < 2026112800) {
        // 1.1.0: phòng chat tự động theo khoá học. Không dựng phòng ngay trong lúc nâng cấp: trên site có hàng nghìn khoá
        // học việc đó kéo dài và có thể quá thời gian của trang nâng cấp. Tác vụ định kỳ sync_course_rooms (mỗi giờ,
        // db/tasks.php) dựng phòng cho mọi khoá học có sẵn; quản trị viên có thể chạy ngay bằng
        // `php admin/cli/scheduled_task.php --execute='\local_nttchat\task\sync_course_rooms'`.
        upgrade_plugin_savepoint(true, 2026112800, 'local', 'nttchat');
    }
    return true;
}
