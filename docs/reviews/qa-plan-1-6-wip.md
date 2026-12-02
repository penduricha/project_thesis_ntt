# Kế hoạch QA 1–6 — đợt triển khai đầu tiên

Phạm vi: repo tại nhánh Arena, bắt đầu từ `a544a121d`. Đây là **WIP**, không phải chứng nhận production, pentest hay kết quả E2E. Không thay đổi volume, DB, hạ tầng đang chạy, Moodle core/plugin hay secret thật. Ưu tiên dùng dữ liệu giả trên môi trường cách ly; người vận hành phê duyệt trước khi đụng dữ liệu có sẵn.

## Đã thực hiện

1. **Compose/Moodle:** NGINX đọc `public/` read-only; PHP-FPM và cron dùng cùng config riêng trong container với biến DB/URL, không sửa config host. FPM cho phép các biến cần thiết; cài mysqli và giữ các thư viện runtime. NGINX hỗ trợ Moodle slash-arguments như `pluginfile.php/.../file.jpg` qua PHP, vẫn chặn truy cập config/CLI. Chưa cài Redis extension hoặc bật Redis/WebSocket Moodle — không giả định realtime đã hoạt động.
2. **Phân quyền/cấu hình:** giữ rào chắn QBank ADMIN. `JWT_SECRET` rỗng chỉ được dùng khóa tạm nếu **tất cả** profile active là dev/test/local; profile trộn production không còn mở đường cho fallback. Thêm unit tests, nhưng chưa chạy JUnit ở máy này.
3. **Phiên:** chưa đổi cơ chế đăng nhập hoặc bật web client gate; hai hệ Vue và mobile cần E2E với Spring/Redis trước rollout. Xem `transactional-web-session-wip.md`.
4. **Moodle chat:** thêm kiểm tra primitives có sẵn vào CI; chưa chỉnh logic plugin, revoke, retention hay membership. Phải xác định chính sách truy cập/retention trước khi sửa hành vi dữ liệu và bật WS.
5. **AI/import:** chưa chạy e2e thật hay migration; giữ worker `server-ai-worker` và quy trình staging trong `ai-fencing-rollout-wip.md`. Không xóa, chuyển hoặc tự sửa dữ liệu task.
6. **Release:** thêm test NGINX thật với FastCGI giả (slash-arguments và path không tồn tại), kiểm tra wiring Compose tĩnh, kiểm tra config PHP với setup giả, và bước CI build Moodle image/kiểm tra extension/FPM config. Không phải kiểm thử TLS/firewall hay triển khai production.

## Kết quả xác minh của đợt này

- PASS `python3 deploy/tests/test_nginx_proxy.py /tmp/ntt-nginx-test/install-gzip/sbin/nginx` (NGINX thật, upstream HTTP/FastCGI giả; không phải Moodle runtime).
- PASS `PYTHONPATH=/tmp/qbank-yaml python3 deploy/tests/test_moodle_compose.py` (phân tích YAML tĩnh, không phải `docker compose config`).
- PASS `php-wasm-cli -l deploy/moodle/config.docker.php`, `php-wasm-cli deploy/tests/test_moodle_docker_config.php`, `php-wasm-cli deploy/tests/test_moodle_ws_primitives.php` (PHP WASM, stub config / primitives, không phải native PHP-FPM/Moodle/Redis).
- PASS `bash -n deploy/up.sh`, `git diff --check`, parse ba file Java bằng tree-sitter; không phải compile/JUnit.
- **Chưa chạy:** Docker/image/Compose, MariaDB/JPA, Spring–Redis E2E, native PHP/Moodle, Flutter/Dart, Android/iOS, TLS/firewall và tải. CI được chỉnh để chạy một số kiểm tra sau khi đẩy nhánh; chưa có kết quả CI mới tại thời điểm viết.

## Cách tiếp tục theo thứ tự trên staging

### 1. Tích hợp và phục hồi

- Kiểm kê/rotate credential nếu từng dùng thật; kiểm tra config Moodle host còn tracked và history/notebook, không dán secret vào log hay ticket. Sao lưu DB, moodledata, Redis nếu cần và **thử restore trên môi trường riêng**. Không dùng `down -v`, không chạy migration hoặc thay grant trên môi trường thật.
- Trên máy Docker trống/cách ly, tạo `deploy/.env` từ `.env.example`, điền secret ngẫu nhiên, cấu hình hosts và URL đúng `moodle.local:8001`. Đọc `deploy/README.md` và `NETWORK-SECURITY.md`; kiểm tra xung đột container/port trước. `docker compose -f deploy/docker-compose.yml config --quiet`, sau đó `bash deploy/up.sh`.
- `docker compose -f deploy/docker-compose.yml ps`; kiểm tra `docker compose -f deploy/docker-compose.yml exec moodle_php php -m` có mysqli, GD, intl, zip, soap; dùng `php-fpm -t` trong container. Kiểm tra cron chạy thực sự (không chỉ container running), DB kết nối; cài Moodle trên DB mới hoặc phục hồi bản sao theo Moodle.
- Mở ba hostname tương ứng, thử login thật, CSS/JS và file khóa học `pluginfile.php/...`, tài nguyên bị hạn chế phải từ chối người không có quyền. Kiểm tra config.php, CLI, moodledata không lộ. Tiến hành backup/restore bản sao và đối chiếu kết quả. Docker Compose mặc định là dev HTTP + root fallback, không public.

### 2. Phân quyền

Với tài khoản test độc lập admin, giảng viên được/chưa được gán môn, sinh viên, guest và tài khoản disabled: thử từng endpoint catalog, câu hỏi, import, AI và Moodle group; sửa ID trực tiếp và kiểm tra cả GET/POST/PUT/DELETE. Xác nhận admin hợp lệ thành công, mọi truy cập chưa được cấp bị từ chối cả khi gọi API trực tiếp; giảng viên QBank hiện cố ý bị chặn. Không bỏ rào chắn chỉ để test UI. Thử gỡ assignment trong khi phiên đang hoạt động. Chạy `bash gradlew test --no-daemon --tests '*AdminJwtTokenProviderTest'` trong `be-web-admin` với JDK 21, sau đó chạy integration tests DB thật.

### 3. Phiên và thiết bị

Test login/2FA, logout/revoke, refresh đồng thời ở hai tab và mất response sau server commit; mở client cũ rồi mới và ngược lại. Test người A logout / B login khi request A chưa trả về, kể cả A đăng nhập lại; tài khoản disabled phải mất quyền. Ngắt Redis/khởi động lại để test fail-closed, không mất hay khôi phục phiên sai. Kiểm thử Flutter Android/iOS release và desktop (nếu hỗ trợ), app bị kill giữa các lần ghi secure storage; certificate không hợp lệ phải bị từ chối. Không bật gate client cũ trước khi hai ứng dụng và rollback được kiểm thử.

### 4. Moodle chat

Trên site riêng, chỉ bật Redis/WS sau khi có thiết kế/approval: kiểm tra Origin, ticket hết hạn, replay cùng tiến trình, sau restart, nhiều tiến trình, logout trước/sau cấp ticket, disable user, Redis offline và reconnect. Test rời/bị kick nhóm và enrolled/suspended/expired, đồng bộ đồng thời, quyền đọc preview inbox cũ và tin mới. Thử payload HTML độc qua các luồng với các vai trò và xác minh an toàn bằng browser, không suy diễn XSS. Kiểm tra TTL Redis theo từng entry, xóa/export theo chính sách đã duyệt, cả backup/AOF; kiểm thử polling fallback khi WS không có. Chưa có kết quả runtime cho các trường hợp này.

### 5. AI/import và lỗi hạ tầng

Trên DB test áp migration có backup và quyền riêng theo `ai-fencing-rollout-wip.md`; chỉ chạy phiên bản worker chuẩn. Hai worker nhận cùng task; thử timeout, mất Redis/DB, crash trước/sau DB commit/event, restart, retry, graceful shutdown, task cũ và đối chiếu kết quả qua polling. Test import lớn/quá giới hạn, file lỗi, hủy/mất mạng, retry không tạo bản ghi kép, đồng thời nhiều replica (giới hạn process-local không phải global). Không dùng dữ liệu sinh viên thật hoặc gửi dữ liệu nhạy cảm tới node AI chưa được duyệt.

### 6. Release và hiệu năng

Chỉ trên staging có hạ tầng do operator cấp: test HTTPS/WSS, chain/SNI/expiry/gia hạn, từ chối cert sai, trusted proxy, Origin/CORS, firewall IPv4/IPv6, Redis ACL, DB grants, log không chứa token/OTP/ticket, retention, alert và restore. Test tải theo số lượng và SLA được thống nhất (không tự đặt số liệu); đo độ trễ, bộ nhớ và truy vấn QBank với dữ liệu lớn, theo dõi 429 và fairness. Kiểm thử accessibility/modal/bàn phím, mobile và theme. Ghi phiên bản, dữ liệu, bước, expected/actual và logs đã redaction; không coi CI chọn lọc là E2E.
