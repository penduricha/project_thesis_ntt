# Rà soát ATTT toàn project — 23/11/2026

## Phạm vi và phương pháp

Rà soát tĩnh theo rủi ro tại commit `380d11f9c`: Moodle 5.3+ (core, theme và đặc biệt plugin `local_nttchat`), Spring `be-web-admin`, cả `server-ai-worker` và `be-server-ai`, QBank Vue, admin Vue cũ, Flutter, Compose/NGINX, CI và một phần dependency/secrets. Không phải kiểm tra từng dòng của Moodle core/vendor, pentest, xác minh cấu hình hay trạng thái triển khai thực tế. Chưa có bằng chứng để chứng nhận an toàn hoặc sẵn sàng production. Mức dưới đây là **ưu tiên xử lý**, không phải CVSS; mức thực tế phụ thuộc topology, tài sản và quyền truy cập.

## Ưu tiên 1 — trước khi mở production

### 1. Vé Moodle WebSocket chưa bảo đảm dùng một lần/toàn cục hoặc thu hồi tức thời — Cao, có điều kiện

**Chứng cứ:** `php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/classes/ws/token.php:38-41,78-96,109-131` phát vé HMAC mặc định 60 giây. `classes/ws/server.php:74-75,522-535` chỉ kiểm tra JTI đã dùng trong bộ nhớ của **từng process**, không kiểm phiên Moodle hiện còn hợp lệ. `classes/observer.php:93-104,113-128` phát lệnh kick qua Redis pub/sub; `classes/redis_store.php:254-269` không lưu lệnh thu hồi; `server.php:58,689-691` mặc định giới hạn tuổi kết nối 8 giờ.

**Rủi ro:** nếu kẻ tấn công đã lấy được một vé hợp lệ, có thể phát lại sang process WebSocket khác hoặc sau restart trong khi vé còn hạn. Vé chưa dùng được cấp trước logout/khóa có thể được dùng sau kick nếu chưa hết hạn, do kick chỉ cắt kết nối đang tồn tại. Pub/sub bị gián đoạn/mất lệnh cũng có thể để kết nối hiện tại sống đến giới hạn tuổi kết nối. Điều này cần có vé hoặc một sự kiện/mất kết nối phù hợp; chưa chứng minh vé có thể bị đánh cắp hay môi trường đang chạy nhiều process. Kết nối đó có thể nhận các sự kiện gửi cho tài khoản. Origin check không thay thế xác thực phiên.

**Khuyến nghị:** trước khi bật WS public, thiết kế store dùng chung với consume một lần atomic và ràng buộc trạng thái phiên/tài khoản khi authenticate, cộng cơ chế revocation có trạng thái bền vững và fail-closed hoặc đóng các kết nối khi mất kênh tin cậy; định kỳ kiểm tra trạng thái phiên/giới hạn tuổi hợp lý. Thiết kế TTL, ordering, cluster và xử lý Redis outage trước triển khai; không chỉ dựa vào kick pub/sub. Kiểm thử replay 2 process/restart, cấp vé rồi logout/khóa trước authenticate, mất Redis/lệnh kick và nhiều phiên song song. Compose hiện không tự khởi WS Moodle; đây là rủi ro khi tính năng được triển khai/bật.

### 2. Quản lý bí mật và lịch sử Git — Cao nếu credential còn sử dụng

**Chứng cứ:** `be-web-admin/api-test.txt:43`, `be-web-admin/src/main/resources/templates/accessTokenLogin.html:18-19` chứa chuỗi JWT. Payload tự khai `exp` đã qua trước ngày rà soát (17/08, 12/09 và 12/10/2026 UTC); chưa xác minh chữ ký, khả năng bị chấp nhận hay hệ thống phát hành, nên không coi đó là bằng chứng truy cập hiện tại. Báo cáo `docs/reviews/remediation-non-php-wip.md` cũng ghi nhận các token từng nằm trong notebook `python_demo_llm`; xóa ở HEAD không làm mất lịch sử.

**Khuyến nghị:** chủ sở hữu kiểm tra nguồn, phạm vi và log, thu hồi/rotate tại hệ thống phát hành nếu từng là credential thật; kiểm tra cả refresh/session/signing keys liên quan theo incident policy, không đăng giá trị. Gỡ token khỏi fixture/template sau khi có kế hoạch, thay bằng dữ liệu giả; rà Git history, artifact, logs và máy CI. Dùng secret manager, phân quyền, hạn dùng và secret scanning CI/pre-commit; xử lý lịch sử sau khi đã thu hồi, điều phối với người sở hữu repo. Không kết luận JWT hết hạn đồng nghĩa mọi secret liên quan đã an toàn.

**Giới hạn scan:** `detect-secrets 1.5.0` scan snapshot các thư mục non-PHP chính, kết quả 619 candidate/48 file, nhiều entropy/keyword nhiễu, chưa triage đầy đủ và không kiểm lịch sử. Một scan regex thô trên file tracked ≤3 MB tìm JWT/private key/GitHub/AWS indicator, không xác minh hiệu lực và không đủ để kết luận không còn bí mật. Không có secret nào được trích trong báo cáo này.

### 3. Môi trường mạng, TLS và đặc quyền DB/Redis — Cao nếu triển khai sai

**Chứng cứ:** `deploy/docker-compose.yml:95-97` mặc định bind HTTP proxy loopback; DB/Redis/worker không publish cổng trong cấu hình khảo sát, nhưng compose dùng cho dev. `:126` cho phép cấu hình MariaDB root host với fallback `%`; `:353-354` fallback Moodle DB root; `:155-159` Redis default user/password. Moodle source mount writable (`:357`). `deploy/NETWORK-SECURITY.md` mô tả rõ mẫu production TLS chỉ cho QBank, không tự bảo vệ vhost Moodle/mobile khác. `application.yaml:116` của Spring và `application.yml:67` của hai worker có `ddl-auto:update` mặc định.

**Rủi ro:** nếu mang mặc định dev vào production, một container bị xâm nhập, credential bị lộ hoặc mạng nội bộ cấu hình rộng có thể mở rộng tác động đến DB/Redis; schema tự đổi khó kiểm soát và rollback. Không có bằng chứng DB hiện đã lộ Internet.

**Khuyến nghị:** chốt sơ đồ production; HTTPS/WSS cho từng vhost, proxy tin cậy, chỉ mở cổng cần thiết, firewall IPv4/IPv6 và hạn chế cả traffic giữa container. Tạo DB user riêng/grant tối thiểu, Redis ACL riêng theo key/channel/command, mật khẩu mạnh, không dùng root/default cho ứng dụng; phân quyền dữ liệu/volume, dùng filesystem read-only nơi khả thi. Thiết kế migration versioned, backup và diễn tập restore; chỉ chuyển `ddl-auto` sang `validate`/`none` sau khi migration được kiểm chứng trên staging. Không tự thay grant, volume, schema hoặc bật cờ rollout ở production.

### 4. Bề mặt XSS và token phía browser — Cao nếu có XSS

**Chứng cứ:** QBank mặc định lưu access/refresh trong IndexedDB (`qbank-console-vue3/src/config.js:48-54`, `src/auth/transactionalSessionStore.js:50-62`); JavaScript cùng origin có thể đọc được. `fe_web_admin` legacy vẫn dùng localStorage; cơ chế phiên đồng bộ mới chưa được port. CSP QBank mặc định là Report-Only (`deploy/nginx/snippets/qbank-csp-report.conf`); enforcement mới là ứng viên staging, chưa phải bảo vệ đang chặn. `docs/reviews/transactional-web-session-wip.md:5-7,16-31` mô tả server gate mặc định tắt và rollout chưa được kiểm chứng.

**Rủi ro:** nếu xảy ra XSS hoặc script cùng origin bị chiếm, token có thể bị đánh cắp; IndexedDB atomic giải quyết một số race, không phải kho bí mật khỏi JavaScript. Không suy ra từ điều này rằng đã có XSS khai thác được.

**Khuyến nghị:** audit các đường render HTML, markdown, nội dung đề/chat, third-party và dependency; test stored/reflected/DOM XSS. Thử CSP enforce trên staging theo `deploy/NETWORK-SECURITY.md`, bảo vệ cả Moodle và các vhost khác bằng policy phù hợp, giảm inline scripts, escaping/sanitization đúng ngữ cảnh. Cân nhắc thiết kế BFF/cookie HttpOnly Secure SameSite đi kèm bảo vệ CSRF và session revocation; đây là thay đổi kiến trúc, không chỉ đổi nơi lưu token. Lập kế hoạch bỏ/nâng cấp frontend cũ, test rollout server gate và revoke phiên/tab cũ; không tự bật gate khi chưa kiểm tương thích.

### 5. Phân quyền và ownership chưa được chứng minh end-to-end — Cao nếu mở thêm role

**Chứng cứ:** `be-web-admin/src/main/java/com/example/be_web_admin/security/SecurityConfig.java:68-78` đặt barrier ADMIN cho assignment/questions/AI/catalog/dashboard vì scope lecturer còn WIP; các route khác mặc định yêu cầu authenticated, không tự chứng minh ownership. `BeWebAdminApplication.java` loại `RepositoryRestMvcAutoConfiguration` và nhiều repository nhạy cảm có `exported=false`: đây là biện pháp tích cực, không chứng minh mọi route/business service đều đúng.

**Khuyến nghị:** giữ nguyên barrier; lập ma trận user/role/object/action với account từ các subject/course khác nhau; test IDOR bằng đổi ID trong URL/body, batch, search, export, import, websocket, chat và cả các endpoint mobile; kiểm thử mỗi service, ownership và trạng thái bị thu hồi trong giao dịch. Tương tự với Moodle: `local_nttchat/classes/external/chat_api.php` dùng validate/require_access ở các hàm đã xem; `group_service.php:115-129,265-297` kiểm privacy khi thêm và owner khi quản lý. Các kiểm tra này không chứng minh toàn bộ API/luồng an toàn. Không bypass Moodle privacy/core khi sửa.

## Ưu tiên 2 — hardening và xác minh

### 6. Moodle chat realtime: Redis trust boundary, lưu preview và race quota — Trung bình/Cao theo môi trường

- `classes/ws/server.php:243-260` nhận payload/kick từ Redis channel và phát tới user được nêu; `classes/redis_store.php:236-246,261-266` publish sự kiện/kick. Bất kỳ principal nào có quyền publish channel tương ứng đều có thể giả sự kiện/kick; đây là ranh giới tin cậy, không phải lỗ hổng remote đã xác minh. Cô lập mạng và dùng Redis ACL theo user/key/channel/command, hạn chế log và theo dõi lỗi; thử client không đủ quyền publish/subscribe.
- `classes/observer.php:195-217` đưa preview nội dung vào stream, `classes/redis_store.php:42-46` giữ tối đa 100 mục, TTL 1 ngày từ lần ghi cuối. `chat_api.php:401-419` chỉ đọc stream của `$USER` sau access check, nhưng hãy đánh giá chính sách lưu dữ liệu cá nhân/backup/TTL, và thử rời/bị loại khỏi nhóm, xóa tài khoản, restore, đọc event tồn đọng; không giả định xóa membership tự xóa toàn bộ event đã gửi.
- `classes/group_service.php:217-225,265-277` kiểm số lượng nhóm/thành viên trước thao tác mà không thấy khóa bao quanh cả check+write. Request đồng thời có thể vượt quota nếu xen kẽ phù hợp; chưa chạy race test. Dùng transactional locking/constraint tương thích Moodle DB, và test nhiều request/process cùng lúc.
- Origin chính xác, giới hạn frame/connection/rate và vé ngắn hạn đều đã có trong WS; production cần thêm test origin, frame fragmentation/size, proxy/WSS, disconnect và Redis outage, không coi code review là bằng chứng runtime.

### 7. AI worker và SSRF/credential vận hành — Trung bình, phụ thuộc cấu hình

`server-ai-worker` và `be-server-ai` không đồng nhất: fencing trong worker đầu chưa port sang cây thứ hai (`docs/reviews/ai-fencing-rollout-wip.md:13-20`); Compose dùng worker đầu, chưa xác minh deployment bên ngoài. Chạy lẫn bản cũ/mới có thể làm mất bảo vệ stale worker. Thiết kế migration/rollback, không chạy lẫn worker cũ, và test transaction MariaDB/Spring/Redis, crash, retry/sweeper, ít nhất hai worker.

`server-ai-worker/.../security/SecurityConfig.java:45-50,65-76` cho phép GET demo, CORS dùng origin patterns: loại `*` chính xác nhưng pattern chứa wildcard vẫn được nhận và danh sách rỗng fallback localhost. `AiAuthFilter` vẫn yêu cầu internal token/fail-closed khi token trống; CORS không thay xác thực. Chỉ cho exact origins cần thiết, bỏ demo ở build/public production và cô lập worker; xác minh cả bản worker kia. `application.yml` worker dùng native forwarded headers: chỉ tin proxy có IP/CIDR xác định, chặn truy cập trực tiếp, test spoofing.

`server-ai-worker/.../service/ai/NodePool.java:342-366` kiểm HTTPS, host suffix và cấu trúc URI; `OllamaClient.java:56-59` không theo redirect. Đây là bảo vệ hữu ích nhưng độ an toàn còn phụ thuộc suffix, DNS, cấu hình node và egress. Dùng suffix có ranh giới hostname rõ ràng, quản lý allowlist và phân quyền đổi node, chặn truy cập mạng nội bộ/metadata ở firewall/egress, test DNS và hostname giả; chưa khẳng định có SSRF khai thác được.

### 8. Import, tính sẵn sàng và tài nguyên — Trung bình

`QbankRequestLimitFilter.java:17-22,35-45` giới hạn import 16 MiB, 2 concurrent/JVM, rate limits chỉ cho route chọn lọc. `ImportQuestionsRequest.java:20-35` giới hạn số dòng và kích thước field; `QuestionImportService.java:69` có budget nhưng import có thể commit từng dòng. Các guard là tích cực, không phải giới hạn toàn hệ thống: nhiều replica nhân concurrency, budget không dừng transaction đang chạy, timeout client không bảo đảm đã hủy.

Test body quá lớn/chunked/slow client, tải song song nhiều replica, Redis lỗi và retry/partial commit; giới hạn ở proxy, tài nguyên DB/heap, queue AI và theo dõi 429/503. Audit riêng upload/file parsing Moodle và chức năng import ngoài QBank (loại, kích thước, malware, path traversal, quyền đọc, lưu ngoài webroot); chưa xác minh toàn bộ upload trong lượt này.

### 9. Mobile, dependency và cập nhật — Trung bình

Flutter main Android manifest đặt `allowBackup=false`, `usesCleartextTraffic=false`; debug override cho phép cleartext. Chưa build/kiểm manifest merged release, iOS transport/Keychain hoặc runtime lưu phiên. Kiểm build release Android/iOS, endpoint HTTPS/WSS, secure storage/backup, logging, jailbreak/root policy theo threat model và các dependency. Không khẳng định release runtime đã được bảo vệ chỉ từ source manifest.

Moodle version trong `public/version.php:32-36` là `5.3+ (Build: 20261021)`; so với advisory/upstream phù hợp và lên lịch cập nhật core/plugin/theme sau test tương thích. Kiểm hỗ trợ và advisory thực tế cho Spring Boot 3.3.0 backend, 3.3.5 worker, JDK, Flutter, PHP, database và container; xây SBOM, quét dependency/image và theo dõi CVE. Không tự coi version cũ là có CVE cụ thể nếu chưa kiểm advisory tương ứng.

## Kiểm thử và giới hạn

- `npm audit --json` cho `qbank-console-vue3` và `fe_web_admin`: 0 advisory tại thời điểm kiểm tra. Chỉ phản ánh dependency/npm advisory được kiểm, không chứng minh an toàn; không bao gồm Gradle, PHP, Flutter, container hay các dự án khác.
- GitHub Actions tại commit `380d11f9c`: Non-PHP checks run `47049056014` success; Moodle UI run `47049056024` success; Moodle Compose smoke run `47049056010` **failure** ở bước `Install and test Moodle through NGINX and PHP-FPM`. Annotation cho biết nhánh deny privacy pass, tiếp theo `REAL CHAT ALLOWED TEST` thất bại do không login được user fixture `ci_chat_user`; chưa xác định nguyên nhân gốc. Run trước commit `6da06d766`, `47048061050`, success. Không kết luận allowed-send pass hoặc lỗi production do kết quả này. Tải full failed log qua `gh` không thành công do EOF host log, nên chỉ dựa metadata/annotation.
- Không có Docker/PHP/MariaDB, Java/Gradle hay Flutter runtime trong sandbox để chạy integration thực; chưa kiểm deploy thực, firewall, TLS, browser/mobile release, pentest, load/race test, Maven/Gradle/Flutter/Moodle/container advisory đầy đủ hoặc secret scan lịch sử. Các test cũ trong WIP có thể dùng stub/mock; đọc giới hạn từng báo cáo trước khi dùng làm bằng chứng.
- Diagnostic người dùng đã cung cấp cho Moodle chat thể hiện privacy cho phép và `can_send_message_to_conversation: yes`; chưa có xác nhận gửi thực thành công. Không liên hệ nó với lỗi login fixture CI khi chưa có bằng chứng.

## Thứ tự triển khai gợi ý

1. Chủ sở hữu triage và thu hồi secret thật; không chờ xóa lịch sử mới rotate.
2. Khoanh vùng topology, thiết kế TLS/WSS, firewall, DB grants, Redis ACL, backup/restore và secret management trên staging.
3. Trước khi public Moodle WS: xử lý one-time/revocation/Redis outage và test thực; giữ fallback phù hợp.
4. Giữ ADMIN barrier; bổ sung integration authorization/IDOR và XSS/CSP; chuẩn bị rollout/rollback phiên web và worker fencing.
5. Sửa/điều tra CI smoke login fixture, chạy lại full suite; bổ sung SCA/SBOM, secret scanning, tests release và load/race; chỉ mở production sau khi rủi ro còn lại được người sở hữu chấp nhận.
