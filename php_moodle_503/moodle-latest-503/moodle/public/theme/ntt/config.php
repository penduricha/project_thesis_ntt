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
 * Theme NTT config: theme con của Boost.
 *
 * Không khai báo lại layout, template hay JavaScript: mọi thứ kế thừa từ Boost (kể cả bản drawers.php đã chỉnh trong
 * repo). Theme chỉ bổ sung SCSS (biến màu/phông trước Bootstrap, quy tắc ghi đè sau cùng).
 *
 * @package    theme_ntt
 * @copyright  2026 NTT
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/lib.php');

$THEME->name = 'ntt';
$THEME->parents = ['boost'];
$THEME->sheets = [];
$THEME->editor_sheets = [];
$THEME->usefallback = true;
$THEME->scss = function($theme) {
    return theme_ntt_get_main_scss_content($theme);
};
// Chạy SAU callback của Boost (Moodle gọi lần lượt theme cha rồi theme con).
$THEME->prescsscallback = 'theme_ntt_get_pre_scss';
$THEME->extrascsscallback = 'theme_ntt_get_extra_scss';
// Nếu biên dịch SCSS lỗi thì quay về CSS dựng sẵn của Boost thay vì trang không có CSS.
$THEME->precompiledcsscallback = 'theme_ntt_get_precompiled_css';
$THEME->rendererfactory = 'theme_overridden_renderer_factory';
// QUAN TRỌNG: các thuộc tính dưới đây KHÔNG được thừa kế từ theme cha, nên phải khai báo lại đúng như Boost.
// Thiếu `yuicssmodules`, Moodle tự nạp thêm bộ CSS YUI cũ (cssreset/cssfonts/cssgrids/cssbase) trước CSS của theme.
// Bộ đó đặt `ol, ul, dl { margin-left: 2em }`, `blockquote, ul, ol, dl { margin: 1em }`, cỡ chữ riêng... nên mọi danh sách
// (thanh menu chính, tab điều hướng phụ, breadcrumb, menu thả xuống...) bị đẩy lệch ~28-32px và các thành phần mất cân xứng.
$THEME->yuicssmodules = [];
$THEME->enable_dock = false;
$THEME->requiredblocks = '';
$THEME->addblockposition = BLOCK_ADDBLOCK_POSITION_FLATNAV;
$THEME->iconsystem = \core\output\icon_system::FONTAWESOME;
$THEME->haseditswitch = true;
$THEME->usescourseindex = true;
// Mũi tên chữ dùng chung của Moodle ($OUTPUT->larrow()/rarrow()/uarrow()/darrow()). Mặc định lõi dùng tam giác ◄ ► ▲ ▼ (xem
// theme_config::check_theme_arrows) và hiện ở: nút "◄ Add"/"Remove ►" của trang gán vai trò/nhóm/cohort, liên kết thảo luận trước/sau
// của forum, điều hướng chương... Đổi sang chevron ‹ › cho cùng ngôn ngữ hình ảnh với các mũi tên SVG của theme (scss/ntt/_arrows.scss).
// Chỉ là giá trị cấu hình do Moodle cho phép theme khai báo; không đổi logic PHP. Giữ ký tự (không dùng HTML/SVG) vì có nơi đặt
// chúng vào thuộc tính value của <input>. Giao diện chỉ dùng chiều trái-phải của LTR (en/vi); chưa xét RTL.
$THEME->larrow = '&lsaquo;';
$THEME->rarrow = '&rsaquo;';
$THEME->uarrow = '&#x2C4;';
$THEME->darrow = '&#x2C5;';
$THEME->activityheaderconfig = [
    'notitle' => true,
];
