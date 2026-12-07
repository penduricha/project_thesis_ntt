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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Strings for component 'qbank_importquestions', language 'vi'
 *
 * @package   qbank_importquestions
 * @copyright 2026 NTTU
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['importfromotherserver'] = 'Nhập câu hỏi từ máy chủ khác';
$string['importfromotherserver_help'] = 'Tải câu hỏi trực tiếp từ một máy chủ khác (ví dụ backend ngân hàng câu hỏi nội bộ) thay vì tải tệp thủ công lên.

Điền thông tin kết nối, xác thực, chọn định dạng dữ liệu máy chủ trả về và danh mục cần nhập, sau đó nhấn **Nhập từ máy chủ**.

Các thiết lập *Bảo mật HTTP* của Moodle (danh sách chặn host và cổng cho phép) vẫn áp dụng cho yêu cầu này. Chỉ quản trị viên hệ thống mới được phép sử dụng tính năng này.';
$string['importfromserverbutton'] = 'Nhập từ máy chủ';
$string['invalidlimit'] = 'Số lượng câu hỏi tối đa phải nằm trong khoảng 0 đến 1000 (0 nghĩa là không giới hạn).';
$string['invalidpath'] = 'Đường dẫn phải bắt đầu bằng "/" và không chứa khoảng trắng hay ký tự điều khiển.';
$string['invalidport'] = 'Cổng kết nối phải là số từ 1 đến 65535.';
$string['invalidtimeout'] = 'Thời gian chờ phải nằm trong khoảng 1 đến 120 giây.';
$string['pluginname'] = 'Nhập câu hỏi';
$string['privacy:metadata'] = 'Plugin Nhập câu hỏi không lưu trữ dữ liệu cá nhân nào; chỉ nhập câu hỏi từ tệp hoặc máy chủ theo định dạng được chọn.';
$string['serverauth'] = 'Xác thực';
$string['serverauth_basic'] = 'Tên đăng nhập và mật khẩu';
$string['serverauth_none'] = 'Không xác thực';
$string['serverauth_token'] = 'API key / Bearer token';
$string['serverauthentication'] = 'Xác thực';
$string['serverbankid'] = 'Mã ngân hàng câu hỏi';
$string['serverconnection'] = 'Kết nối máy chủ';
$string['serverdataformat'] = 'Định dạng dữ liệu';
$string['servererror'] = 'Không thể lấy dữ liệu câu hỏi từ máy chủ khác. {$a}';
$string['servererror_empty'] = 'Máy chủ trả về phản hồi rỗng.';
$string['servererror_htmlresponse'] = 'Máy chủ trả về trang HTML thay vì dữ liệu câu hỏi định dạng "{$a}". Vui lòng kiểm tra lại đường dẫn API và thông tin xác thực.';
$string['servererror_http'] = 'Máy chủ phản hồi mã HTTP {$a}.';
$string['servererror_invalidutf8'] = 'Phản hồi từ máy chủ không phải văn bản UTF-8 hợp lệ.';
$string['servererror_invalidxml'] = 'Phản hồi từ máy chủ không phải XML hợp lệ: {$a}';
$string['servererror_jsonresponse'] = 'Máy chủ trả về dữ liệu JSON thay vì định dạng thô "{$a}".';
$string['serverfilter'] = 'Bộ lọc câu hỏi';
$string['serverfilternotused'] = 'URL tệp trực tiếp được tải nguyên trạng nên không áp dụng bộ lọc.';
$string['serverhost'] = 'IP / Tên miền máy chủ';
$string['serverlimit'] = 'Số câu hỏi tối đa';
$string['serverpassword'] = 'Mật khẩu';
$string['serverpath'] = 'Đường dẫn API / tệp';
$string['serverport'] = 'Cổng';
$string['serverscheme'] = 'Giao thức';
$string['servertimeout'] = 'Thời gian chờ (giây)';
$string['servertoken'] = 'API key / token';
$string['servertopic'] = 'Chủ đề / danh mục';
$string['servertype'] = 'Loại máy chủ';
$string['servertype_fileurl'] = 'URL tệp trực tiếp';
$string['servertype_help'] = '**REST API**: Moodle gửi yêu cầu GET tới đường dẫn cùng các tham số truy vấn *bank*, *topic*, *limit* và *format*, và kỳ vọng phần thân phản hồi chứa nội dung câu hỏi đúng định dạng đã chọn bên dưới.

**URL tệp trực tiếp**: Moodle tải nguyên tệp tại đường dẫn đã nhập mà không thêm tham số lọc.';
$string['servertype_rest'] = 'REST API';
$string['serverusername'] = 'Tên đăng nhập';
$string['serververifyssl'] = 'Xác minh chứng chỉ SSL';
