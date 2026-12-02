# QA kế hoạch 1–6: đợt hai (WIP)

Dùng dữ liệu giả; các kiểm thử tự động chỉ chạy trong CI GitHub-hosted cách ly và Redis disposable. Không có thay đổi cấu trúc hay dữ liệu Moodle thật, không cấu hình server production. Mọi kịch bản chưa có kết quả pass trong Actions vẫn là **chưa xác nhận**.

## Tăng phạm vi kiểm thử

- Moodle Compose: workflow `.github/workflows/moodle-compose-smoke.yml` tạo MariaDB mới và moodledata riêng trên runner mới, cài Moodle, gọi qua NGINX → PHP-FPM → MariaDB; thử login admin, asset, slash arguments và chặn đường dẫn nội bộ. Spring được thay bằng upstream giả để NGINX khởi động: **không phải full-stack**. Guard từ chối chạy script ngoài GitHub Actions và từ chối container trùng tên; không chạy trên Docker host thực.
- Phiên: `AuthSessionRedisIntegrationTest` gọi Java `AuthSessionStore` thật qua Spring Data Redis/Lettuce đến Redis cô lập; test lifecycle WEB/MOBILE, marker rollout, thu hồi, đồng thời mobile, disable account (repository giả) và Redis không sẵn sàng. Không phải test HTTP, JPA hay browser, không xóa DB Redis (`FLUSHDB`).
- Mở rộng các test Spring đã có về role, scope, session và 2FA; toàn bộ unit test AI worker. Phần lớn sử dụng mocks, không phải thực nghiệm với DB/network/LLM thật.
- Các test Moodle, Java và workflow mới phải được kiểm tra kết quả của commit này trong Actions. `Non-PHP checks` run [46793900794](https://github.com/penduricha/project_thesis_ntt/actions/runs/46793900794) của `52be7946d`: backend-unit và ai-unit pass, các test frontend/PHP/NGINX pass, build Moodle image và extension pass, nhưng **php-fpm -t thất bại exit 78**. Chưa truy cập được raw log runner trong môi trường này; CI mới xuất chi tiết lỗi thành annotation để chẩn đoán.

## Còn lại / bỏ qua nếu không khả thi

- Test Spring–MariaDB/Redis và QBank frontend thật, login/2FA đầy đủ, nhiều browser/tab, rollback/backup, Moodle plugin membership/realtime/WS/XSS, Android/iOS, AI node ngoài, mạng/TLS và hiệu năng production. Chưa triển khai test với dữ liệu thật; cần staging, thiết bị, chính sách retention và TLS/firewall do operator quản lý.
- Không bật WS plugin hoặc gate web cũ, không thu hồi credentials hay thay DB/volume hiện hữu. Theo dõi kết quả CI; nếu lỗi cần xử lý trước khi coi smoke là pass. Chi tiết các bước còn lại ở `qa-plan-1-6-wip.md`.
