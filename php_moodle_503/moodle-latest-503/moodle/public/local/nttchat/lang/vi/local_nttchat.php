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
 * Chuỗi tiếng Việt cho local_nttchat.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'Nhóm chat NTT';
$string['nttchatgroups'] = 'Nhóm chat';
$string['nttchat:creategroup'] = 'Tạo và quản lý nhóm chat của mình';

// Trang.
$string['pagetitle'] = 'Nhóm chat';
$string['pageintro'] = 'Mỗi khoá học có sẵn một phòng chat tự động. Bạn cũng có thể tự tạo nhóm, thêm hoặc bớt thành viên và trò chuyện ngay trong ngăn kéo tin nhắn. Tin nhắn nhóm là tin nhắn Moodle bình thường.';
$string['creategroup'] = 'Tạo nhóm';
$string['newgroup'] = 'Nhóm chat mới';
$string['groupname'] = 'Tên nhóm';
$string['groupnameplaceholder'] = 'Ví dụ: Nhóm ôn TOEIC Part 5';
$string['searchmembers'] = 'Thêm thành viên';
$string['searchplaceholder'] = 'Gõ ít nhất 2 ký tự của tên';
$string['nosearchresults'] = 'Không tìm thấy ai.';
$string['selectedmembers'] = 'Thành viên đã chọn';
$string['nomembersselected'] = 'Chưa chọn thành viên nào.';
$string['yourgroups'] = 'Nhóm của bạn';
$string['nogroups'] = 'Bạn chưa ở trong nhóm chat nào.';
$string['membercount'] = '{$a} thành viên';
$string['owner'] = 'Chủ nhóm';
$string['openchat'] = 'Mở chat';
$string['manage'] = 'Quản lý';
$string['closemanage'] = 'Đóng';
$string['save'] = 'Lưu';
$string['cancel'] = 'Huỷ';
$string['add'] = 'Thêm';
$string['remove'] = 'Xoá';
$string['members'] = 'Thành viên';
$string['leavegroup'] = 'Rời nhóm';
$string['leaveconfirm'] = 'Rời nhóm này? Bạn sẽ không nhận tin nhắn của nhóm nữa.';
$string['deletegroup'] = 'Giải tán nhóm';
$string['deleteconfirm'] = 'Giải tán nhóm và xoá toàn bộ tin nhắn của nhóm với mọi người? Không hoàn tác được.';
$string['removeconfirm'] = 'Xoá {$a} khỏi nhóm này?';
$string['directmessage'] = 'Nhắn tin riêng';
$string['directmessagehelp'] = 'Tìm một người và bắt đầu cuộc trò chuyện riêng.';
$string['sendmessage'] = 'Nhắn tin';
$string['messagingdisabled'] = 'Trang web đang tắt tính năng nhắn tin.';

// Lỗi.
$string['invalidname'] = 'Tên nhóm phải từ 1 đến {$a} ký tự.';
$string['invaliduser'] = 'Không thể thêm người dùng {$a} vào nhóm.';
$string['cannotaddmember'] = '{$a} không nhận tin nhắn từ bạn nên không thể thêm vào nhóm.';
$string['needmembers'] = 'Hãy chọn ít nhất một thành viên khác.';
$string['toomanymembers'] = 'Một nhóm có tối đa {$a} thành viên.';
$string['toomanygroups'] = 'Bạn chỉ được làm chủ tối đa {$a} nhóm.';
$string['groupnotfound'] = 'Không tìm thấy nhóm.';
$string['onlyowner'] = 'Chỉ chủ nhóm mới làm được việc này.';
$string['cannotremoveowner'] = 'Không thể xoá chủ nhóm. Hãy rời nhóm hoặc giải tán nhóm.';
$string['notmember'] = 'Người này không ở trong nhóm.';

// Báo tin mới theo thời gian thực.
$string['newmessagefrom'] = 'Tin nhắn mới từ {$a}';
$string['newgroupmessage'] = '{$a->from} trong {$a->group}';

// Cài đặt.
$string['settingschatpageicon'] = 'Biểu tượng tin nhắn mở trang chat';
$string['settingschatpageicon_desc'] = 'Biểu tượng tin nhắn ở thanh trên mở trang chat toàn màn hình thay cho ngăn kéo tin nhắn của Moodle. Tắt để giữ ngăn kéo.';
$string['settingsrealtime'] = 'Báo tin nhắn mới theo thời gian thực';
$string['settingsrealtime_desc'] = 'Hiện thông báo và cập nhật số tin chưa đọc khi có tin mới. Cần Redis (xem README).';
$string['settingspollinterval'] = 'Chu kỳ kiểm tra (giây)';
$string['settingspollinterval_desc'] = 'Mỗi tab đang mở hỏi tin mới theo chu kỳ này. Khi không có gì mới, mỗi lần hỏi chỉ tốn một lệnh Redis. Từ 2 đến 60.';
$string['settingsmaxgroupmembers'] = 'Số thành viên tối đa mỗi nhóm';
$string['settingsmaxgroupsperuser'] = 'Số nhóm tối đa một người được làm chủ';
$string['redisstatus'] = 'Kết nối Redis';
$string['redisstatus_ok'] = 'Đã kết nối.';
$string['redisstatus_notconfigured'] = 'Chưa cấu hình. Thêm $CFG->local_nttchat_redis vào config.php (xem README của plugin).';
$string['redisstatus_noext'] = 'Chưa cài extension "redis" của PHP.';
$string['redisstatus_failed'] = 'Đã cấu hình nhưng không kết nối được máy chủ. Chat vẫn chạy; thông báo sẽ chậm theo chu kỳ làm mới của lõi.';

// Phòng chat khoá học.
$string['courseroom'] = 'Khoá học';
$string['courseroomhelp'] = 'Mọi người đang ghi danh trong khoá học này tự động ở trong phòng.';
$string['courseroomreadonly'] = 'Phòng chat của khoá học đi theo danh sách ghi danh nên không sửa được ở đây.';
$string['courseroomleave'] = 'Bạn không rời được phòng chat của khoá học khi còn ghi danh. Dùng "Tắt thông báo" trong ngăn kéo tin nhắn nếu không muốn nhận thông báo.';
$string['settingscourserooms'] = 'Phòng chat tự động theo khoá học';
$string['settingscourserooms_desc'] = 'Mỗi khoá học có một phòng chat nhóm, thành viên là những người đang ghi danh còn hiệu lực. Thành viên tự đổi theo ghi danh. Tắt đi thì giữ nguyên các phòng đã có nhưng không cập nhật nữa.';
$string['tasksynccourserooms'] = 'Đồng bộ phòng chat khoá học với danh sách ghi danh';

// WebSocket.
$string['wsstatus'] = 'Máy chủ WebSocket';
$string['wsstatus_running'] = 'Đang chạy: {$a->connections} kết nối từ {$a->users} người, đã nối kênh Redis: {$a->redis}.';
$string['wsstatus_down'] = 'Chưa chạy ở cổng {$a}. Chat vẫn hoạt động: trình duyệt tự quay về kiểm tra tin mới vài giây một lần. Bật bằng: php public/local/nttchat/cli/ws_server.php --verbose (xem README).';
$string['settingswsenabled'] = 'Đẩy tin bằng WebSocket';
$string['settingswsenabled_desc'] = 'Gửi tin mới và tín hiệu "đang gõ" tức thì qua WebSocket. Cần chạy máy chủ ở cli/ws_server.php (xem README); khi máy chủ không chạy, chat tự quay về kiểm tra định kỳ.';
$string['settingswsurl'] = 'Địa chỉ WebSocket công khai';
$string['settingswsurl_desc'] = 'Địa chỉ trình duyệt dùng để nối, ví dụ wss://lms.example.com/nttchat-ws khi đứng sau reverse proxy. Để trống sẽ dùng tên máy của site với cổng bên dưới (ws:// cho site http, wss:// cho site https).';
$string['settingswsbind'] = 'Địa chỉ lắng nghe';
$string['settingswsbind_desc'] = '127.0.0.1 (mặc định) chỉ nhận reverse proxy chạy cùng máy. Dùng 0.0.0.0 để nhận kết nối trực tiếp từ mạng (chỉ dùng khi phát triển, không có TLS).';
$string['settingswsport'] = 'Cổng WebSocket';
$string['settingswsorigins'] = 'Origin được phép thêm';
$string['settingswsorigins_desc'] = 'Mỗi dòng một origin (ví dụ https://lms.example.com). Địa chỉ site luôn được phép. Trình duyệt từ origin khác bị từ chối, nhờ vậy trang web lạ không dùng được phiên đăng nhập của người đang truy cập.';
$string['settingswsmaxconn'] = 'Số kết nối tối đa';
$string['settingswsmaxconn_desc'] = 'Cho mỗi tiến trình máy chủ. Giới hạn của select() trên hệ điều hành là khoảng 1000.';

// Thêm lỗi.
$string['errorconversationnotfound'] = 'Không tìm thấy hội thoại.';
$string['errorinvaliduser'] = 'Bạn không thể bắt đầu chat với người này.';
$string['errorcannotmessage'] = 'Người này không nhận tin nhắn từ bạn.';

// Trang chat.
$string['chatmenuitem'] = 'Chat';
$string['chatpagetitle'] = 'Chat';
$string['chatsearchplaceholder'] = 'Tìm cuộc trò chuyện';
$string['chatnewchat'] = 'Chat mới';
$string['chatnewgroup'] = 'Nhóm mới';
$string['chattabsall'] = 'Tất cả';
$string['chattabsdirect'] = 'Cá nhân';
$string['chattabsgroups'] = 'Nhóm';
$string['chatnoconversations'] = 'Chưa có cuộc trò chuyện nào. Bấm nút bút chì để bắt đầu.';
$string['chatnomatches'] = 'Không có cuộc trò chuyện nào khớp.';
$string['chatemptytitle'] = 'Tin nhắn của bạn';
$string['chatemptytext'] = 'Chọn một cuộc trò chuyện ở bên trái hoặc bắt đầu cuộc mới.';
$string['chatplaceholder'] = 'Nhập tin nhắn';
$string['chatsend'] = 'Gửi';
$string['chattyping'] = '{$a} đang nhập';
$string['chattypingmany'] = 'Nhiều người đang nhập';
$string['chatonline'] = 'Đang online';
$string['chatlive'] = 'Trực tiếp';
$string['chatreconnecting'] = 'Đang nối lại';
$string['chatdelayed'] = 'Chưa bật cập nhật trực tiếp nên trang tự làm mới vài giây một lần.';
$string['chatpolling'] = 'Tự làm mới';
$string['chatloadolder'] = 'Tin cũ hơn';
$string['chatnomessages'] = 'Chưa có tin nhắn. Hãy chào một câu!';
$string['chatsendfailed'] = 'Chưa xác nhận gửi. Kiểm tra hội thoại trước khi thử lại.';
$string['chatsendreason'] = 'Lỗi gửi: {$a}';
$string['chatsendnotallowed'] = 'Moodle hiện không cho phép bạn gửi trong hội thoại này. Hãy kiểm tra quyền nhắn tin và cài đặt riêng tư hoặc liên hệ của người nhận với quản trị viên.';
$string['chatunknownsenderror'] = 'Không nhận được chi tiết lỗi. Hãy kiểm tra kết nối và phiên đăng nhập.';
$string['chatdetails'] = 'Thông tin';
$string['chattoday'] = 'Hôm nay';
$string['chatyesterday'] = 'Hôm qua';
$string['chatstartchat'] = 'Bắt đầu chat';
$string['chatback'] = 'Quay lại';
$string['chatyou'] = 'Bạn';
$string['chatmanagegroups'] = 'Quản lý nhóm';
$string['chatpicker'] = 'Tìm người';
$string['chatpickerempty'] = 'Gõ tên để tìm.';
$string['chatloaderror'] = 'Không tải được. Hãy thử lại.';
$string['chatretry'] = 'Thử lại';
$string['chatgroupdetails'] = 'Thông tin nhóm';
$string['chatconversationmuted'] = 'Đã tắt thông báo';

$string['filtergroups'] = 'Lọc nhóm theo tên';
$string['filtergroupsnomatches'] = 'Không có nhóm nào khớp.';

// Quyền riêng tư.
$string['privacy:metadata:redis'] = 'Thông báo tin mới tạm thời được giữ trong Redis tối đa một ngày (và tối đa 100 mục cho mỗi người nhận) để khung chat bù tin sau khi mất kết nối. Bản thân tin nhắn do hệ thống nhắn tin của lõi lưu.';
$string['privacy:metadata:redis:userid'] = 'ID người dùng nhận thông báo (thông báo nằm trong hộp thư của người này).';
$string['privacy:metadata:redis:conversationid'] = 'ID hội thoại chứa tin nhắn.';
$string['privacy:metadata:redis:messageid'] = 'ID tin nhắn mới.';
$string['privacy:metadata:redis:senderid'] = 'ID người dùng đã gửi tin nhắn.';
$string['privacy:metadata:redis:sendername'] = 'Họ tên đầy đủ của người gửi tin nhắn.';
$string['privacy:metadata:redis:groupname'] = 'Tên hội thoại nhóm (để trống với chat 1-1).';
$string['privacy:metadata:redis:preview'] = 'Đoạn xem trước nội dung tin nhắn (tối đa 120 ký tự).';
$string['privacy:metadata:redis:timecreated'] = 'Thời điểm tin nhắn được gửi.';
$string['privacy:path:inbox'] = 'Thông báo tin mới (Redis)';

$string['chatjumplatest'] = 'Đến tin nhắn mới nhất';
