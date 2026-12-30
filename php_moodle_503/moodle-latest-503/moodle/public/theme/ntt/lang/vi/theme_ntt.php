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
 * Chuỗi ngôn ngữ (Tiếng Việt) cho theme_ntt.
 *
 * @package    theme_ntt
 * @copyright  2026 NTT
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['brandcolor'] = 'Màu thương hiệu';
$string['brandcolor_desc'] = 'Đổi màu chính. Để trống thì dùng xanh của đề án (#004b87).';
$string['choosereadme'] = 'NTT là giao diện của đề án, kế thừa Boost: giữ nguyên bố cục và template, thêm bảng màu của đề án, phông Be Vietnam Pro và các thành phần bo góc.';
$string['configtitle'] = 'NTT';
$string['pluginname'] = 'NTT';
$string['privacy:metadata'] = 'Giao diện NTT không lưu dữ liệu cá nhân.';
$string['rawscss'] = 'SCSS thô';
$string['rawscss_desc'] = 'SCSS hoặc CSS thêm vào cuối cùng của stylesheet.';
$string['rawscsspre'] = 'SCSS thô khởi tạo';
$string['rawscsspre_desc'] = 'SCSS thêm vào trước mọi thứ, thường dùng để khai báo biến.';

$string['drawer_current'] = 'Đang xem';
$string['profile_nav_title'] = 'Tổng quan hồ sơ';
$string['profile_nav_hint'] = 'Đi nhanh đến mục';
$string['calendar_quick_title'] = 'Tổng quan tháng';
$string['calendar_quick_hint'] = 'Chọn ngày để đến lịch Moodle. Dấu chấm đánh dấu ngày có sự kiện.';
$string['calendar_quick_toggle'] = 'Hiện hoặc ẩn tổng quan tháng';
$string['grader_density'] = 'Thu gọn hàng';
$string['privatefiles_expand'] = 'Mở rộng danh sách tệp';

$string['grader_visible_students'] = 'Học viên trên trang này';
$string['qbank_view'] = 'Kiểu hiển thị danh sách câu hỏi';
$string['qbank_view_cards'] = 'Thẻ';
$string['qbank_view_table'] = 'Bảng';
$string['qbank_details'] = 'Chi tiết';
$string['qbank_expand_all'] = 'Mở tất cả';
$string['qbank_collapse_all'] = 'Thu gọn tất cả';
$string['qbank_count'] = 'Câu hỏi trên trang này';
$string['qbank_sort_by'] = 'Sắp xếp theo';

$string['qr_title'] = 'Tổng quan kết quả';
$string['qr_options'] = 'Tùy chọn báo cáo';
$string['qr_kpi_attempts'] = 'Lượt làm bài';
$string['qr_kpi_attempts_hint'] = '{$a} lượt đã chấm';
$string['qr_kpi_students'] = 'Học viên có điểm';
$string['qr_kpi_students_hint'] = 'Cách tính điểm: {$a}';
$string['qr_kpi_average'] = 'Điểm trung bình';
$string['qr_kpi_average_hint'] = '{$a} điểm tối đa';
$string['qr_kpi_pass'] = 'Đạt từ 50% điểm';
$string['qr_kpi_pass_hint'] = '{$a->count}/{$a->total} học viên';
$string['qr_kpi_hardest'] = 'Câu khó nhất';
$string['qr_kpi_hardest_hint'] = 'Trung bình {$a->pct}. Dễ nhất: {$a->easy}';
$string['qr_ds_distribution'] = 'Phân bố điểm';
$string['qr_ds_questions'] = 'Điểm trung bình theo câu';
$string['qr_type_bar'] = 'Cột';
$string['qr_type_line'] = 'Đường';
$string['qr_type_pie'] = 'Tròn';
$string['qr_chart_type'] = 'Loại biểu đồ';
$string['qr_data_shown'] = 'Dữ liệu hiển thị';
$string['qr_export_png'] = 'Lưu ảnh (PNG)';
$string['qr_export_csv'] = 'Tải dữ liệu (CSV)';
$string['qr_show_table'] = 'Xem bảng số liệu';
$string['qr_students'] = 'Học viên';
$string['qr_average'] = 'Trung bình';
$string['qr_questions'] = 'Câu hỏi';
$string['qr_x_grade'] = 'Điểm (thang {$a})';
$string['qr_x_question'] = 'Câu hỏi';
$string['qr_tier_high'] = 'Giỏi';
$string['qr_tier_good'] = 'Khá';
$string['qr_tier_fair'] = 'Trung bình';
$string['qr_tier_low'] = 'Yếu';
$string['qr_level_easy'] = 'Dễ';
$string['qr_level_medium'] = 'Vừa';
$string['qr_level_hard'] = 'Khó';
$string['qr_fig_distribution'] = 'Phân bố điểm';
$string['qr_fig_distribution_sub'] = 'Số học viên trong từng khoảng điểm, theo điểm tính cuối cùng. Đường nét đứt là điểm trung bình.';
$string['qr_fig_tiers'] = 'Học viên theo xếp loại';
$string['qr_fig_tiers_sub'] = 'Tỷ lệ học viên theo mức điểm so với điểm tối đa.';
$string['qr_fig_questions'] = 'Điểm trung bình theo từng câu';
$string['qr_fig_questions_sub'] = 'Điểm trung bình tính theo % điểm tối đa của từng câu. Đường nét đứt là mức trung bình chung.';
$string['qr_fig_levels'] = 'Câu hỏi theo độ khó';
$string['qr_fig_levels_sub'] = 'Tỷ lệ câu hỏi theo mức trả lời đúng trung bình.';
$string['qr_col_range'] = 'Khoảng điểm';
$string['qr_col_students'] = 'Học viên';
$string['qr_col_share'] = 'Tỷ lệ';
$string['qr_col_question'] = 'Câu hỏi';
$string['qr_col_average'] = 'Điểm trung bình';
$string['qr_col_max'] = 'Điểm tối đa';
$string['qr_col_percent'] = 'Trung bình, % điểm tối đa';
$string['qr_col_tier'] = 'Xếp loại';
$string['qr_col_class'] = 'Nhóm';
$string['qr_col_questions'] = 'Số câu';
$string['qr_note_bin'] = 'Mỗi cột (hoặc điểm) gộp các điểm trong một khoảng rộng {$a} điểm.';
$string['qr_approximate'] = 'Xếp loại gần đúng: khoảng điểm nằm vắt qua ranh giới được xếp theo điểm giữa.';
$string['qr_empty'] = 'Chưa có điểm để vẽ biểu đồ.';

$string['ql_summary'] = 'Tóm tắt bài kiểm tra';
$string['ql_grade_label'] = 'Điểm của bạn';
$string['ql_attempts_made'] = 'Số lượt đã làm';
$string['ql_open_report'] = 'Mở báo cáo kết quả';
$string['ql_none'] = 'Bạn chưa làm bài kiểm tra này.';
$string['ql_attempts_title'] = 'Các lượt làm của bạn';
$string['ql_trend'] = 'Điểm theo từng lượt';
$string['ql_col_attempt'] = 'Lượt';
$string['ql_col_actions'] = 'Thao tác';
$string['qs_overview'] = 'Tổng quan bài làm';
$string['qs_banner_todo'] = 'Còn câu hỏi chưa được trả lời.';
$string['qs_banner_done'] = 'Bạn đã trả lời tất cả các câu hỏi.';
$string['qs_banner_info'] = 'Kiểm tra trạng thái các câu hỏi trước khi nộp bài.';
$string['qs_go_first'] = 'Đến câu {$a}';
$string['qs_answered'] = 'Đã trả lời';
$string['qs_unanswered'] = 'Chưa trả lời';
$string['qs_flagged'] = 'Đã gắn cờ';
$string['qs_questions'] = 'Các câu hỏi';
$string['qs_show_details'] = 'Xem chi tiết từng câu';
$string['qs_hide_details'] = 'Ẩn chi tiết từng câu';

// Trang Messages (island MessagesEmpty).
$string['msg_title'] = 'Chọn một cuộc trò chuyện';
$string['msg_text'] = 'Chọn một cuộc trò chuyện trong danh sách, hoặc tìm một người để bắt đầu cuộc trò chuyện mới.';
$string['msg_action'] = 'Tìm người';
$string['msg_back'] = 'Quay lại Tin nhắn';
