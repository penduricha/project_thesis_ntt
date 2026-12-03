# Moodle UI: phạm vi xác minh và kiểm thử tích hợp còn lại

Các fixture trong `deploy/tests/test-moodle-chat-ui.mjs`, `test-moodle-responsive-drawers.mjs`,
`test-moodle-quiz-drawer.mjs` và `test-moodle-react-filter.mjs` chạy Chromium với trang/service mô phỏng.
Chúng không thay thế kiểm thử Moodle thật, kiểm thử screen reader, hay đánh giá bảo mật đầy đủ.
Workflow Moodle Compose smoke cài Moodle/MariaDB thật, chọn theme NTT, kiểm tra CSS qua HTTP và
chạy trình duyệt với drawer trên một khóa học mới. Test chỉ kiểm tra mở/đóng, collapse-all, mount
React và trạng thái `pageitem` được giả lập; nó **không** chạy quiz, chat hoặc WebSocket end-to-end.

## Các bước cần chạy trong môi trường Moodle thử nghiệm cô lập

Dùng bản sao dữ liệu thử nghiệm và tài khoản thử nghiệm; không gây mất kết nối, gửi payload hoặc tạo
hàng loạt hội thoại trên production. Đảm bảo theme NTT được chọn và đã purge caches.

1. **120 hội thoại:** tạo tối thiểu 120 hội thoại core có tin và có thứ tự thời gian khác nhau cho
   một tài khoản; đối chiếu với giao diện nhắn tin core. Đăng nhập bằng tài khoản đó, đếm và tìm
   các hội thoại ngoài 100 kết quả đầu, kiểm tra hội thoại nhóm, hội thoại chưa đọc và hội thoại mới.
   Fixture hiện chứng minh giới hạn trong client bằng API giả, chưa xác minh hành vi API thật.
   Không tự nâng giới hạn hay thiết kế phân trang cho đến khi kiểm thử này xác nhận cách API sắp xếp,
   xử lý hội thoại chưa có tin và quy mô dữ liệu.
2. **Accessibility:** dùng keyboard Tab, Shift+Tab, mũi tên trái/phải, Home/End, Enter/Space cho
   ba tab và các action trong chat; xác nhận focus, lọc, tên và trạng thái được đọc bằng NVDA/Firefox
   hoặc VoiceOver/Safari; kiểm tra nút đến tin mới khi có tin chưa xem, zoom 200%/400% và reduced motion.
   Fixture chỉ xác nhận một phần thao tác bàn phím và thuộc tính ARIA.
3. **Quiz/drawer:** mở quiz thật trong attempt, summary, submit và review; kiểm tra vị trí hai drawer,
   mở/đóng từng cái, cả hai, cuộn trang, nút điều hướng câu, đồng hồ, sticky footer và màn hình sáng/tối.
   Thử 320/390/639/640/767/768/1023/1024/1279/1280/1440/1920 CSS px và zoom 200%; ở dưới 1280px
   giữ breakpoint Boost, từ 1280px hai drawer NTT được đặt sát mép. Các trang có bảng rộng, RTL,
   editing, activity và cấu hình khối cũng cần kiểm tra; ảnh chụp fixture không xác nhận trang thật.
4. **Mất phản hồi gửi:** trong hai tài khoản thử nghiệm, dùng proxy/network tool cô lập để cho request
   gửi đến server rồi bỏ phản hồi về client, kiểm tra tin đã lưu hay chưa trước khi bấm retry. So sánh
   số tin, id, nội dung và thứ tự hai phía. Chưa chứng minh trùng hay an toàn; không thay đổi logic
   PHP/idempotency dựa trên fixture.
5. **Nội dung/XSS:** trên môi trường cô lập, gửi văn bản có ký tự HTML, thẻ và thuộc tính nguy hiểm
   trong các định dạng Moodle được phép, bằng tài khoản ít quyền; kiểm tra API trả dữ liệu và DOM của
   người nhận. Không coi kiểm tra tĩnh `innerHTML` là bằng chứng có hoặc không có XSS; đối chiếu bộ lọc
   thực tế của Moodle, capability và CSP.
6. **Realtime:** với hai trình duyệt/tài khoản, kiểm tra message, typing, unread, reconnect, chuyển tab
   và mất mạng; thử cả WebSocket đang hoạt động lẫn polling fallback. Stack Compose hiện chưa cấu hình
   WebSocket server/proxy như mô tả trong `deploy/NETWORK-SECURITY.md`, nên không mặc định là đã test.

## Build AMD

Mã nguồn `amd/src` và file triển khai `amd/build` đều đã cập nhật. Build chuẩn là Grunt của Moodle.
Trong sandbox khi `npm ci` gặp lỗi xác thực TLS với gói GitHub, đã dùng build mục tiêu Babel/Terser tại
`deploy/scripts/build-nttchat-amd.cjs` (không tắt TLS). Để tái tạo cần Node 22 và dependency ngoài repo:

```bash
npm install --prefix /tmp/ntt-amd --no-audit --no-fund @babel/core@7.17.5 @babel/preset-env@7.16.11 terser@5.51.4
NODE_PATH=/tmp/ntt-amd/node_modules node deploy/scripts/build-nttchat-amd.cjs
```

Các phiên bản transitives do npm resolve có thể khác; khi có đầy đủ công cụ Moodle, nên build lại bằng
Grunt và chạy lại fixture cùng kiểm thử tích hợp. Không cần thay đổi logic PHP; chỉ bổ sung chuỗi ngôn ngữ.
