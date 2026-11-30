# Bản vá bảo mật đang thực hiện — chưa sẵn sàng triển khai

Dựa trên commit `0e373fc9e`. Thay đổi nằm trong working tree, chưa commit, chưa push và chưa triển khai. Không áp schema vào database thật.

## Đã làm trong lượt này

- Vue: reset trạng thái 2FA khi reset phiên; loại bỏ kết quả 2FA đến muộn theo generation và session JWT, chặn retry/SSE khi đổi session, giới hạn chức năng quản trị tài khoản giả cho demo, có cảnh báo ở sáu ngôn ngữ.
- Spring: chặn tạm thời **mọi** giảng viên vào các endpoint questions, AI, catalog và dashboard để fail-closed. Đây là biện pháp tạm gây gián đoạn, **không phải** phân quyền theo môn hoàn chỉnh. Admin vẫn được phép theo các kiểm tra khác hiện có.
- Flutter: bổ sung kiểm tra tương quan session trong các request và retry REST chat; bỏ in lỗi bắt tay WebSocket có thể chứa vé. Chưa kiểm tra Dart/Flutter runtime, chưa xử lý đầy đủ vòng đời controller/socket.
- Những chỉnh sửa cấu hình mạng trước đó vẫn ở working tree; không coi là đã deploy hoặc đã xác minh toàn hệ thống.

## Kết quả thực tế

- `node tools/check-session-isolation.mjs`: kiểm tra mock deferred cho response 2FA cũ, khóa quản trị tài khoản giả, 401 không retry với session khác.
- Các script Vue login, enrollment-security, CRUD lifecycle, subject CRUD, topic picker, course import, i18n, syntax, network config và build chạy thành công. Đây không phải E2E backend hay Flutter.
- `git diff --check` thành công. Build còn cảnh báo chunk lớn.
- NGINX thử lại với binary cục bộ đang có thất bại: binary build không có module gzip nhưng cấu hình hiện có directive gzip; không coi đây là kiểm tra NGINX pass ở trạng thái hiện tại. Lệnh unittest discovery cũng không phù hợp vì file test là script nhận đường dẫn nginx.

## Còn bắt buộc trước khi kết luận hoàn tất

1. Thiết kế migration và API quản lý phân công; lọc các danh sách và dashboard, kiểm tra tài nguyên từng môn ở mọi đường đọc/ghi, bao gồm draft, import, revision, AI task/suggestion. Thay barrier tạm bằng kiểm thử phân quyền thật cho admin, giảng viên được/không được phân công, ID bị đoán và rút phân công.
2. Hoàn thiện vòng đời đăng nhập/đăng xuất đa tab và Flutter chat/controller/socket (bao gồm cùng admin đăng nhập lại, callbacks và thao tác đang chờ); audit mobile 2FA. Các kiểm tra session hiện có không đủ chứng minh không còn race.
3. Kiểm tra Spring/JPA và Flutter thực tế, TLS/WSS thực tế, CORS/origin, Redis/DB không lộ cổng và redaction xuyên proxy/application/observability. Cần xác minh MariaDB Compose 11.4 có chấp nhận schema gốc: MariaDB WASM 11.8.9 từng từ chối CHECK self-parent.
4. Chạy kịch bản login/2FA với Spring, Redis và MariaDB thật: đổi tài khoản, logout, response muộn, mất mạng và các race DB/Redis. Môi trường hiện tại thiếu Docker, toolchain Flutter/Gradle và database server native; các mock/WASM/Redis primitive trước đây không thay thế kiểm thử này.
