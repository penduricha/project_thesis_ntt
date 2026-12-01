# Quản lý chương — cập nhật tên qua API

Nút Quản lý chương mở `BaseModal`. Admin dùng hệ thống thật có thể sửa từng tên,
nhấn Lưu và tiếp tục trong modal; màn hình tải lại catalog và câu hỏi để cập nhật
các vị trí/filter. Chỉ đổi tên `ntt_topics`: ID, thứ tự, cấu trúc cha và FK câu hỏi
không đổi. Chế độ demo chỉ xem, không giả vờ ghi vào DB. Thêm/xóa chương không
thuộc chức năng này.

`PUT /api/web/admin/catalog/subjects/{subjectId}/topics/{topicId}` yêu cầu ADMIN,
body `{ "topicName": "...", "expectedName": "..." }`. Backend khóa subject và
so sánh tên gốc, xác thực tên/kiểm trùng trước khi lưu. Hai lệnh đổi tên qua endpoint
này được tuần tự hóa theo subject; kiểm tra tên gốc không phải revision monotonic và
không bảo vệ trước mọi thao tác SQL ngoài luồng (ví dụ đổi A→B→A). Ràng buộc unique
của DB vẫn được áp dụng. 409 tên cũ, 404 hoặc kết quả không chắc chắn yêu cầu tải lại
trước khi sửa tiếp; khi timeout không tự gửi lại PUT. Bản ghi có thể đã được lưu ngay
cả khi client mất phản hồi. Quyền DB ứng dụng cần cho phép đọc và update tên chương.

## Kiểm tra

- `npm run test:topic-manager-browser` dùng Vue/Chromium với API **mock**, không có
  Spring hoặc DB; kiểm modal, validate, PUT, giữ modal, refresh, conflict và kết quả
  không chắc chắn. Chạy Vite với `VITE_API_BASE_URL=/api/web` tại cổng 5177 như test
  transactional browser; cần Playwright và Chromium.
- `bash gradlew test --no-daemon --tests '*TopicUpdateTest'` tại `be-web-admin` chạy
  JUnit mock cho service (cần JDK 21 và tải Gradle/dependencies). CI có thêm test này.
  JUnit mock không kiểm kết nối DB, transaction thực hoặc authorization HTTP.
- Trên staging có Spring Boot, Redis, MariaDB và tài khoản admin: khởi động backend
  **từ source mới**, kiểm DB backup/quyền, rồi chạy Vue `VITE_API_BASE_URL=/api/web npm
  run dev -- --host 127.0.0.1 --port 5177` (proxy Vite tới `localhost:8080`). Đăng nhập,
  chọn môn, mở modal, sửa một tên và lưu; xác nhận modal vẫn mở, input bị khóa, nút
  quay về Sửa, tên mới xuất hiện ở filter và vẫn còn sau refresh trang. Đối chiếu
  `topic_id`, `subject_id`, `topic_name` trong `ntt_topics` và FK câu hỏi trước/sau;
  test trùng tên, hai tab sửa đồng thời, kết nối gián đoạn và tài khoản không có quyền.
  Đừng dùng dữ liệu production cho test phá hoại; không bật auth gate chỉ để test này.

Trong môi trường agent: browser mock pass, Java service/DTO được compile và thử bằng
stub repository (không phải Spring/JPA); Gradle không tải được do giới hạn mạng.
**Chưa chứng minh end-to-end với Spring Boot/MariaDB thật.**
