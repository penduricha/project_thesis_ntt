# Bản vá bảo mật đang thực hiện — chưa sẵn sàng triển khai

Nhánh này gồm commit WIP `416afbd4e` và merge commit `93a462967` từ `feature/apply-ui-project-thesis` tại `00f8489e5`, cùng các thay đổi hardening tiếp theo. Chưa triển khai và chưa áp schema vào database thật. Phần `php_moodle_503` trong merge khớp feature, không sửa source plugin.

## Đã làm trong lượt này

- Vue: reset trạng thái 2FA khi reset phiên; loại bỏ kết quả 2FA đến muộn theo generation và session JWT, chặn retry/SSE khi đổi session, giới hạn chức năng quản trị tài khoản giả cho demo, có cảnh báo ở sáu ngôn ngữ.
- Spring: chặn tạm thời **mọi** giảng viên vào các endpoint questions, AI, catalog và dashboard để fail-closed. Đây là biện pháp tạm gây gián đoạn, **không phải** phân quyền theo môn hoàn chỉnh. Admin vẫn được phép theo các kiểm tra khác hiện có.
- Flutter: bổ sung kiểm tra tương quan session trong các request và retry REST chat; bỏ in lỗi bắt tay WebSocket có thể chứa vé. Những thay đổi vòng đời mới ở dưới vẫn chưa được kiểm tra bằng Dart/Flutter runtime.
- Những chỉnh sửa cấu hình mạng trước đó đã được commit; không coi là đã deploy hoặc đã xác minh toàn hệ thống.

## Tiếp tục sau commit WIP

- Thêm migration thủ công `be-web-admin/sql/2026-11-23-subject-lecturer-assignments.sql` với khóa chính theo (admin, môn) và các khóa ngoại. Không tự cấp môn cho tài khoản cũ. Chưa chạy trên database thật.
- Thêm API admin `GET /api/web/admin/subject-assignments/{lecturerId}/subjects`, `PUT`/`DELETE /api/web/admin/subject-assignments/{lecturerId}/subjects/{subjectId}`. Thao tác cấp/thu hồi khóa hàng admin đích trong transaction, cấp idempotent, lưu người cấp từ principal; chỉ có API, chưa có giao diện quản lý.
- Đã thêm mã WIP kiểm tra phạm vi môn từ DB cho catalog, question/revision/import, nháp, dashboard và AI job/suggestion; danh sách lọc trong truy vấn trước phân trang, dashboard giảng viên tính lại theo môn và không dùng cache toàn cục. Hoạt động Redis cũ không có subject ID nên tạm trả rỗng cho giảng viên; AI task không gắn câu hỏi bị từ chối với giảng viên. Barrier ADMIN-only **vẫn giữ** và giảng viên vẫn chưa sử dụng được các API này.
- Cơ chế dự kiến khóa đọc hàng tài khoản trong transaction, cấp/thu hồi khóa ghi cùng hàng; import kiểm từng dòng trong transaction riêng. Đây là WIP, **chưa chứng minh** khóa JPA và JDBC cùng transaction/isolation trên MariaDB thật hoặc đầy đủ các đường truy cập. Đường gửi AI giữ khóa trong lúc gọi worker HTTP (có thể lâu), dùng READ_COMMITTED để lần kiểm task sau Redis lock không mắc snapshot cũ; cần kiểm thử timeout/deadlock và side effect worker/DB. Không gỡ barrier trước integration tests.
- Flutter WIP: dùng generation cho login/logout, `session_id` để phân biệt lần đăng nhập (kể cả cùng admin) và các kiểm tra trước khi xóa phiên hoặc điều hướng. Logout cũ không chủ ý xóa/dừng phiên mới; refresh đồng thời được nhóm theo identity. Chat tuần tự hóa start/stop, gắn thế hệ vào kết quả REST, callback/socket, hàng đợi và timer; các màn chi tiết/nhóm/chọn người ràng buộc phiên ban đầu. Viết `app_mobile/test/chat_session_race_test.dart` và bổ sung `auth_storage_race_test.dart`, nhưng **chưa chạy `flutter test`/`dart analyze`**.
- Cần rà thêm mọi luồng Flutter, đặc biệt splash/auto-login, mobile 2FA, nhiều isolate/tab và lỗi storage một phần. Storage dùng nhiều key, cơ chế queue chỉ trong một isolate và không đảm bảo atomic khi app bị giết. Đọc JWT chỉ để đối chiếu phía client, không thay việc server xác thực; token legacy so khớp nguyên văn nên refresh có thể phải khởi động lại chat. Không coi bản vá là bằng chứng loại bỏ mọi race.
- Vue: bắt session đồng bộ lúc gọi Axios, tránh gửi request A với token B khi chuyển trước microtask. Bổ sung xử lý logout muộn, đăng xuất ở tab khác, thay session và response thông tin cá nhân cũ. Đây vẫn không phải chứng minh đầy đủ mọi race đăng nhập, 2FA hoặc đa tab.
- Test mới: các kiểm thử Node về request/response, logout đến muộn, sự kiện tab cũ và cùng tài khoản đăng nhập lại; test JUnit cho service và method authorization được viết nhưng chưa chạy bằng Spring. JDT compile/chạy logic service thật với stub repository/JDBC, không phải Spring/JDBC/JPA. MariaDB WASM 11.8.9 chạy migration 2 lần, FK, idempotency, rollback và kiểm tra role/trạng thái bằng SQL trên schema admin/subject tối giản; không phải MariaDB 11.4, JDBC hay schema sản phẩm đầy đủ.

## Kết quả thực tế

- `node tools/check-session-isolation.mjs`: kiểm tra mock deferred cho response 2FA cũ, khóa quản trị tài khoản giả, 401 không retry với session khác.
- Các script Vue login, enrollment-security, CRUD lifecycle, subject CRUD, topic picker, course import, i18n, syntax, network config và build chạy thành công. Đây không phải E2E backend hay Flutter.
- `git diff --check` thành công. Build còn cảnh báo chunk lớn. Eclipse JDT chạy SubjectScope thật với repository/transaction flag giả và QuestionSpecs thật với CriteriaBuilder giả; không phải Spring/JPA/SQL. Có thêm JUnit về scope, draft, predicate và dashboard nhưng chưa chạy. Tree-sitter không báo lỗi mới ngoài các cú pháp Dart 3 đã không được grammar này hỗ trợ trước đó; đây không phải `dart analyze` hay `flutter test`.
- Redis server 6.2.14 cục bộ: hai script Lua enrollment (100 races) và takeover (50 races) pass lại; các script này chỉ kiểm primitive Redis, không gọi Spring hay MariaDB. MariaDB WASM 11.8.9 chạy lại assignment migration và subject SQL pass; subject harness đã loại CHECK bị lỗi, không chứng minh DDL sản phẩm nguyên bản.
- NGINX 1.27.5 có gzip: `deploy/tests/test_nginx_proxy.py` pass syntax, headers, QBank proxy và Moodle FastCGI XFF/Forwarded, WS 101 Spring, rate limit và redaction với upstream giả. Moodle FastCGI nay ghi đè XFF bằng IP kết nối trực tiếp và xóa Forwarded do client cung cấp, cùng giả định proxy trực tiếp của QBank. Không bao gồm TLS, ứng dụng thật hay cấu hình production end-to-end.
- Sau merge Moodle `00f8489e5`: 20 file PHP thay đổi pass syntax với PHP WASM 8.3 và 8.5; AMD source/build JavaScript pass Node syntax. `deploy/tests/test_moodle_ws_primitives.php` pass các kiểm tra thuần ticket và frame trong PHP WASM 8.3 và 8.5. CLI WASM báo mã thoát 0 cả khi có lỗi lint, nên kiểm kết quả bằng chuỗi thành công chứ không chỉ mã thoát. Đây không phải PHP-FPM, Moodle, Redis, trình duyệt, WebSocket thực, authorization hay kiểm thử replay. NPM runtime cảnh báo Node hiện tại thấp hơn engine yêu cầu.
- Compose hiện không bật WS server/proxy của plugin Moodle; xem `deploy/NETWORK-SECURITY.md`. Cơ chế fallback polling được plugin mô tả nhưng chưa test trong Moodle thật.

## Tiếp tục hardening: đăng nhập, XSS và cấu hình

- Vue: khi đăng nhập hoặc bước TOTP bị timeout/rời màn hình, hủy request và từ chối lưu response đến muộn kể cả transport không tuân theo hủy. Nếu đã lưu phiên nhưng profile còn chờ, hủy chỉ xóa phiên thuộc lần đó; nếu session khác đã thay thế thì chỉ detach. Việc hủy client không đảo ngược tác dụng đã xảy ra ở server (bao gồm token đã cấp hoặc cập nhật phiên).
- Silent refresh gộp request theo identity của từng session, không để session mới chờ chung kết quả cũ; không đặt retry timer do lỗi của session đã thay thế. Nếu trình duyệt không có Web Locks thì vẫn chưa bảo đảm phối hợp refresh rotation giữa nhiều tab.
- Loại hai `v-html` render icon, chuyển sang các SVG shape/thuộc tính hình học có allowlist; kiểm tra mọi icon hiện có và các payload HTML/handler bị từ chối. Đây không phải audit XSS toàn diện, refresh token vẫn trong `localStorage` và CSP vẫn Report-Only. Production build từ chối khởi tạo nếu bật demo.
- NGINX: đã tái hiện `/.env.png` trả 200 khi có file giả do regex static thắng regex chặn; chuyển regex chặn Moodle/QBank lên trước regex static, test `.env.png`, Moodle CLI/Gruntfile và file tĩnh hợp lệ. FastCGI Moodle loại thêm header giả `Proxy`, forwarded port/prefix; test bằng server FastCGI giả.
- CORS backend web chuyển từ origin patterns sang danh sách origin chính xác và fail-closed khi danh sách rỗng/wildcard. Đã thêm `CorsConfigurationTest`, **chưa chạy JUnit/Spring**. Cấu hình WS và CORS AI worker vẫn cho phép patterns, cần origin chính xác khi vận hành.
- Test lượt này: `npm run test:login`, `test:enrollment-security`, `test:icon-security`, `check:syntax`, `build`, `node tools/check-network-config.mjs`, NGINX harness; Node test dùng mock/jsdom, NGINX dùng upstream giả. Không thay thế test thực tế. Compose chưa build/up; source `fe_web_admin` vẫn thiếu, NGINX chưa mount Moodle public.

## Còn bắt buộc trước khi kết luận hoàn tất

1. Kiểm thử migration/API quản lý phân công và tất cả phạm vi môn trên Spring/JPA/MariaDB thật, đặc biệt pagination, nháp và Redis cũ, AI, rút quyền song song với đọc/ghi, role/status update, isolation và các đường ngoài controller. Chỉ thay barrier tạm sau kiểm thử phân quyền thật cho admin, giảng viên được/không được phân công, ID bị đoán và rút phân công.
2. Chạy Flutter analyzer/test và kiểm thử các race mới trên thiết bị/web, audit splash/auto-login và mobile 2FA, gồm nhiều isolate/tab và storage lỗi giữa các key. Các kiểm tra session hiện có không đủ chứng minh không còn race.
3. Kiểm tra Spring/JPA và Flutter thực tế, TLS/WSS thực tế, CORS/origin, Redis/DB không lộ cổng và redaction xuyên proxy/application/observability. Cần xác minh MariaDB Compose 11.4 có chấp nhận schema gốc: MariaDB WASM 11.8.9 từng từ chối CHECK self-parent.
4. Chạy kịch bản login/2FA với Spring, Redis và MariaDB thật: đổi tài khoản, logout, response muộn, mất mạng và các race DB/Redis. Môi trường hiện tại thiếu Docker, toolchain Flutter/Gradle và database server native; các mock/WASM/Redis primitive trước đây không thay thế kiểm thử này.

## Các lệnh kiểm tra khi có môi trường

- `cd app_mobile && cp -n .env.example .env && flutter analyze && flutter test test/auth_storage_race_test.dart test/chat_session_race_test.dart` (tệp `.env` chỉ là cấu hình local; chỉnh cho môi trường, không commit bí mật).
- `cd be-web-admin && ./gradlew test --tests '*SubjectScopeTest' --tests '*ScopedEndpointsTest' --tests '*QuestionSpecsScopeTest' --tests '*AssignedDashboardTest' --tests '*SubjectAssignment*Test'` chỉ là test mock; vẫn cần test Spring/JPA + MariaDB + Redis thực trước khi mở lecturer.
