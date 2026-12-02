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

## Kết quả đợt hai (đã quan sát)

- [Moodle Compose smoke 46796108943](https://github.com/penduricha/project_thesis_ntt/actions/runs/46796108943) **pass tại `79b98115b`**: Moodle cài mới bằng CLI, MariaDB 11.4, PHP-FPM thật, NGINX thật, kiểm tra PHP extension/cấu hình, slash arguments, đăng nhập admin, static file và chặn đường dẫn nội bộ. Không gồm Spring, chat realtime, permission matrix đầy đủ hay Moodle backup/restore. Kịch bản guest/password sai bổ sung sau run này cần CI mới xác nhận.
- [Non-PHP checks 46796109045](https://github.com/penduricha/project_thesis_ntt/actions/runs/46796109045) tại `79b98115b`: backend-unit, Redis integration và frontend pass; AI-unit mở rộng phát hiện một test sai do regex `(?i)` không case-fold chữ `Đ`. Đã sửa regex sang Unicode case-fold và thêm test; **cần CI commit mới xác nhận**. Từng có một run khác lỗi tải dependency, không coi là kết quả test.
- Trên máy sandbox: Redis server thật (đóng gói qua redislite) chạy Lua session/rate-limit pass; NGINX thật/FastCGI giả kiểm tra port công khai pass. Chromium + Vue thực tế với HTTP giả pass test refresh đa tab, response thất lạc, stale 2FA/SSE, IDB unavailable, token rollout và sửa chương. Không phải Spring/browser E2E. IDB vẫn đọc được bằng JS, và gate cũ chưa được bật.
- Khó khả thi trong sandbox: không có Docker/PHP native/Flutter trên máy local; chưa có thiết bị, môi trường TLS hay production. Các case Spring–MariaDB thật, Flutter, Moodle chat WS/membership, AI với DB/worker/LLM thật, backup/restore, TLS/firewall và tải **chưa chạy**, không xem là đạt.

### Cập nhật kết quả sau sửa lỗi

- Commit code/test `9523e7a61`: [Non-PHP checks 46796664776](https://github.com/penduricha/project_thesis_ntt/actions/runs/46796664776) **pass**: frontend, backend-unit mở rộng, Redis session integration và toàn bộ unit test AI. Test AI xác nhận sửa Unicode theo phạm vi test, không chứng minh AI node/DB thực.
- Cùng commit: [Moodle isolated Compose smoke 46796664762](https://github.com/penduricha/project_thesis_ntt/actions/runs/46796664762) **pass**, gồm guest không truy cập admin, sai/đúng mật khẩu và các ca smoke nêu trên. Đây là runner GitHub mới với dữ liệu giả và Spring giả, không phải full Compose/Spring hay staging production.
- Đã sửa PHP-FPM pool và `SERVER_PORT` công khai cho Moodle, những lỗi làm các run trước thất bại. Port được lấy từ Host số và Moodle vẫn đối chiếu wwwroot; đây không phải cấu hình tin cậy TLS/LB. Các trường hợp chưa chạy liệt kê ở trên vẫn giữ nguyên.
