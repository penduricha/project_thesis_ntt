# Xử lý P0/P1/P2 ngoài PHP — WIP, chưa sẵn sàng production

## Cập nhật 2026-12-10: WEB auth source migration / AI fencing (chưa rollout)

`fe_web_admin` và QBank Vue có source path access-memory + refresh HttpOnly cookie; backend Origin/CSRF, cookie rotation và idempotency response cũng đã được bổ sung. `APP_AUTH_COOKIE_WEB_REQUIRED` vẫn mặc định **false** để không khóa client/tab cũ; không được coi đây là rollout. QBank auth/security suites + build và `fe_web_admin` cookie/log/network checks + build pass; Web Locks fallback được source-checked, nhưng chưa có Spring/Redis/MariaDB, HTTPS reverse-proxy hoặc browser verification. Login/logout fail closed khi thiếu Web Locks; refresh cần shared localStorage key nếu không có Web Locks. Trạng thái chi tiết và gate còn lại: `cookie-web-session-wip.md`.

Worker `server-ai-worker` giữ các claim-token fencing/sweeper source changes đã ghi nhận bên dưới; migration/grant và rollout chưa chạy. Với Compose worker `be-server-ai`, source hiện resolve DNS mỗi request, loại RRset chứa địa chỉ non-public theo classifier worker, rồi pin CONNECT relay vào IP đã duyệt trong khi giữ hostname TLS/SNI; đã thêm JUnit cho resolver/relay/allowlist nhưng chưa compile hoặc chạy do sandbox thiếu JDK. Chưa test Spring/Redis/MariaDB thật hay egress từ container; không sẵn sàng production.

Các mô tả trạng thái auth bên dưới là lịch sử trước source migration cookie và không còn mô tả active runtime. Các mô tả worker/AI vẫn chỉ là trạng thái source WIP, không phải kết quả production verification.

## Phạm vi và điều kiện tiên quyết

Không sửa mã PHP/Moodle. Không chạy migration, không cấp quyền DB, không thay đổi volume,
không deploy và không thu hồi/rotate secret thật. Nhánh feature `6f0a9f117` có phần
ngoài PHP giống HEAD `c435df040` tại thời điểm bắt đầu đợt này.

**Bắt buộc:** quản trị viên phải thu hồi/rotate các token từng hardcode trong
`python_demo_llm/test_llm.ipynb` và `fix_error_quiz.ipynb`, kiểm tra nơi tái sử dụng
và log. Xóa khỏi file hiện tại không xóa lịch sử Git, bản clone, artifact hoặc log.
Hai notebook giờ lấy `COLAB_URL` và `COLAB_TOKEN` từ environment; không ghi lại
vào notebook/output. `deploy/tests/check_notebook_credentials.py` chỉ là kiểm tra
hẹp token dạng literal, không thay thế secret scanning toàn bộ repo/lịch sử.

## Đã thay đổi trong source

- Theo lựa chọn của chủ dự án, khôi phục `fe_web_admin` từ parent của commit
  `7014a7f08`, trừ `.env` cũ; cập nhật lockfile/dependencies, dùng URL API cùng
  origin, bỏ log object lỗi và xóa `toString` lộ mật khẩu. **Trạng thái session WEB
  trong đoạn lịch sử này đã được thay thế bởi source cookie migration ở đầu trang**;
  vẫn chưa xác minh tương thích Spring/Redis thật hoặc 2FA tích hợp. Không công bố
  trang cho production trước khi hoàn tất browser/backend tests và rollout đồng bộ.
- Sửa `.dockerignore` không đưa biến `.env.*`, khóa và certificates vào context;
  cho phép ảnh cần thiết của hai frontend. Image NGINX kiểm tra cú pháp với hostname
  giả trong bước build rồi khôi phục cấu hình tên service thật. Cần test Docker
  thực tế; syntax test không kiểm runtime DNS, proxy hoặc TLS.
- Compose tích hợp cho backend và worker cùng `MARIADB_DBS`; tắt worker demo
  issue-type seed vào DB chính và thêm `stop_grace_period: 160s`. **Không tự gộp hoặc di chuyển dữ liệu** từ DB cũ
  `ai_worker`; cần backup, migrations, grants và thử trên staging. Compose vẫn là
  dev và `ddl-auto=update` vẫn có thể sửa schema: không chạy thay đổi này lên DB
  hiện hữu trước khi đánh giá schema và dữ liệu.
- Hai cây AI worker: startup validates node URL/token giống policy runtime; sweeper
  có thể hết hạn task `pending` ngay cả khi không có node, bằng UPDATE có điều kiện
  trạng thái và thời hạn. Cache/PubSub vẫn là best-effort, MariaDB là nguồn sự thật;
  đây **không** sửa race giữa các lượt xử lý task `running`.
- Backend không log/trả upstream body hay exception message từ `AiWorkerClient`;
  đã bổ sung JUnit nhưng chưa chạy được. Không loại trừ mọi nguồn log nhạy cảm khác.
- Android release không dùng debug signing; lấy cấu hình từ environment hoặc
  `android/key.properties` không commit. Cần đủ `ANDROID_KEYSTORE_PATH`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` hoặc
  các property `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. Đường dẫn
  tương đối tính từ `app_mobile/android`; thiếu cấu hình khi tạo release sẽ báo lỗi.
  Chưa build Android để xác nhận; phải test cả trường hợp có/không có khóa.
- Có workflow CI non-PHP cho Vue, notebook check, build image NGINX và một số JUnit.
  Workflow chưa chạy tại GitHub; không bao gồm đầy đủ integration tests, Flutter,
  security scan toàn repo, image scan hay kiểm chứng sản phẩm production.

## Blocker còn lại — không được coi là đã vá

1. **P1 AI fencing:** claim lại task `running` chưa có lease/epoch riêng; worker cũ
   có thể ghi kết quả/suggestions cho lượt mới. Cần migration lease, CAS trên mọi
   chuyển trạng thái, transaction cho suggestions + result, và xử lý cache/events
   sau commit. Test JPA/MariaDB thật với worker chậm, reclaim, shutdown, lỗi commit,
   retry, Redis outage và nhiều instance. Không deploy AI quan trọng trước khi xong.
2. **P1 auth web — source đã chuyển, rollout còn chặn:** QBank và `fe_web_admin`
   giữ access JWT trong memory, refresh JWT trong HttpOnly cookie; không lưu refresh
   JWT vào localStorage/IndexedDB. Cookie gate vẫn false, nên server còn tương thích
   legacy WEB client và chưa đạt cookie-only. Chưa chạy Spring/Redis/MariaDB,
   HTTPS reverse-proxy hay browser E2E; không bật gate hoặc mở production. Xem
   `cookie-web-session-wip.md` để biết Web Locks và no-lock behavior.
3. **P1 production infrastructure:** TLS/cert/DNS/LB, DB users/grants/migrations,
   Redis ACL riêng (DB index không phải ACL), audit secret và egress firewall chưa
   provision/test. Compose mặc định vẫn fallback root, dùng Redis default và có thể
   tự sửa schema; chưa production-ready. Không chỉ đổi bind address thành public.
   `deploy/NETWORK-SECURITY.md` là hướng dẫn, không phải bằng chứng hạ tầng an toàn.
4. **P2 Flutter:** lưu nhiều key và promote 2FA chưa nguyên tử qua crash/isolate;
   cần thiết kế record có version, migration/recovery và test fault injection với
   secure storage thật. Android signing cũng chưa được kiểm chứng bằng Gradle.
5. **P2 kiểm thử CI:** cần Docker Compose, Spring/JPA/MariaDB/Redis, Dart/Flutter,
   trình duyệt thật cùng backend, TLS/WSS, failover/outage, security/dependency
   scanners và kiểm thử quyền/khả năng phục hồi trên staging. API availability,
   Pub/Sub và log redaction cần kiểm thử trong môi trường thực tế.

## Kết quả xác minh cục bộ

- Rerun 2026-12-10 sau các sửa đổi cookie/no-Web-Locks: QBank `check:syntax`,
  `test:login`, `test:network-status`, `test:enrollment-security`,
  `test:vue-security`, `build` pass; `fe_web_admin` cookie-auth contract,
  log-redaction/network checks và `build` pass. Auth tests dùng mock; QBank JS
  chunk vẫn cảnh báo >500 kB. `git diff --check` pass.
- `npm ci`, `npm audit --audit-level=high`, network config check, production build
  của `fe_web_admin`: pass; audit trả 0 advisory tại thời điểm chạy.
- Vue QBank: network config check (kể cả chặn path có query/fragment), `test:login`,
  `test:session-store-experimental`, `test:enrollment-security`, `check:syntax`, `build` pass; HTTP trong các test
  auth là fake/mocked, không phải E2E. Bundle có cảnh báo >500 kB.
- Notebook literal check pass. NGINX thật với fake upstream pass proxy syntax,
  header, WS handshake, rate limiting và log checks; không kiểm TLS thật.
- Các câu SQL expiry trích trực tiếp từ repository chạy trên MariaDB WASM 11.8.9:
  hết hạn, claim xen kẽ và timestamp pass. Không phải MariaDB 11.4, JDBC hay JPA.
- Tree-sitter parse các Java đã sửa pass; đây không phải compile. JUnit mới chưa
  chạy do thiếu JDK/Gradle dependencies; Docker, Flutter/Dart và Android Gradle
  cũng chưa chạy trong môi trường này. Không được thay những test đó bằng kết quả
  syntax/mocks ở trên.

## Bổ sung WIP chống lạm dụng request (chưa hoàn tất 6 yêu cầu)

- Bộ đếm chat dùng Redis Lua atomic; các thao tác có dùng limiter (`send`, `new`,
  `search`, `ticket`) trả 503 khi Redis lỗi hoặc không có kết quả, thay vì fail-open;
  vượt quota trả 429. Tính sẵn sàng chat giảm khi Redis lỗi. Script Lua trích từ
  source đã test 40 lời gọi song song trên Redis riêng, không phải test Spring.
- Quota QBank theo admin đã xác thực + nhóm hành động trước MVC parsing, import
  semaphore 2/JVM; body import 16 MiB ở hai vhost dev và mẫu TLS QBank. Xem giới
  hạn, caveat, hành vi retry và trusted proxy trong `deploy/NETWORK-SECURITY.md`.
  Chưa có concurrency phân tán, queue AI có giới hạn hoặc hard deadline thực thi.
  Spring có giới hạn body 16 MiB riêng cho import trước JSON parsing; test JUnit
  đã viết nhưng chưa chạy. Không để ingress khác bypass NGINX.
- Forwarded headers mặc định tắt để tránh tin proxy không rõ ràng; cần thiết kế
  trusted proxy có kiểm thử trước khi bật, nếu không login IP/audit gom về proxy.
  Không phải thiết lập firewall, HTTPS, WAF hay chống DDoS thực tế.
- Login web/mobile trả 429 + Retry-After cho LOCKED, body không đổi. Test Vue
  mock pass; có thêm test Java và Dart nhưng chưa chạy. Phải kiểm tra frontend
  chính, app mobile, admin mock và proxy bằng môi trường thật trước triển khai.
  Chưa giải quyết việc tài khoản bị kẻ khác cố ý làm cạn quota.
- **AI fencing vẫn chưa vá**: không triển khai AI production khi thiếu migration,
  claim/lease theo lượt trên mọi đường ghi (gồm sweeper, retry, shutdown), transaction
  kết quả + suggestions, và cache/sự kiện sau commit có đối soát. Hai source worker
  cần được đồng bộ; không coi sửa riêng một UPDATE là hoàn thành. Chưa test race
  bằng Spring/JPA/MariaDB/Redis. Production ACL/grant, TLS, WAF, secret rotation,
  backup/restore và migration thật cũng chưa thực hiện; Compose vẫn chỉ là dev.
- JUnit và Dart mới chưa được compile/chạy vì môi trường hiện tại thiếu JDK 21,
  Gradle dependencies và Flutter; CI workflow đã thêm các lớp backend test nhưng
  chưa xác minh workflow chạy. NGINX fake upstream đã kiểm `Content-Length` quá
  lớn và body chunked trả 413, không thay cho test Spring thật.

## WIP tiếp theo: import body và budget

- `QbankRequestLimitFilter` từ chối import >16 MiB ngay cả khi gọi Spring trực
  tiếp (sau JWT, trước MVC), đọc tối đa giới hạn + 1 byte khi không có độ dài;
  chỉ áp cho import. Hai slot local giới hạn số body đang buffer nhưng không phải
  giới hạn phân tán. NGINX vẫn cần cho slow clients và chặn trước Spring. Chưa
  test servlet/Tomcat thật, memory pressure, chunked hoặc client disconnect trực
  tiếp vào Spring. Không mở trực tiếp backend để tận dụng filter này.
- Service có budget hợp tác 15 giây sau khi vào service: khi đã hết thời gian,
  không bắt đầu transaction dòng tiếp theo, báo các dòng đã xác nhận và mã
  `IMPORT_TIME_BUDGET`. Các giao dịch từng dòng trước đó vẫn commit như cũ. Đây
  không hủy JDBC/commit đang chạy, không tính thời gian nhận/parse body, có thể
  quá 15 giây, không phải hard deadline. Vue hiển thị riêng và không tự retry.
  Test JUnit chưa chạy; test Vue mock cho partial budget pass.
- Chưa áp distributed semaphore bằng Redis TTL: lease có thể hết trong khi worker
  cũ vẫn ghi. Muốn bảo đảm giới hạn cần cơ chế ownership/fencing phù hợp với
  transaction import, xử lý crash/mất mạng và kiểm thử nhiều JVM/DB thật; không
  coi TTL đơn thuần là bảo đảm. Chưa thay đổi account lock để tránh vô tình làm
  yếu bảo vệ brute force/TOTP. Firewall, WAF, TLS, grants, ACL, backup và thu hồi
  token phụ thuộc hạ tầng/nhà phát hành thật và chưa được triển khai.

Người dùng xác nhận topology dự kiến: **chưa có deployment, NGINX trực tiếp TLS**.
Kế hoạch staging nằm trong `deploy/NETWORK-SECURITY.md`. Không có tài nguyên nào
được tạo/cấu hình thực tế trong lượt này; DNS, certificate, WAF, firewall, ACL,
backup và thu hồi token vẫn chưa thực hiện.

### Vue: giới hạn bổ sung (chưa đủ điều kiện production)

- Reset phiên xóa XML/tên tệp, lựa chọn, log và state cấu hình mock; hủy/kiểm tra thế hệ cho một số tác vụ nền. Role backend bắt đầu unknown; preview chỉ hạ quyền giao diện và không phải authorization. Khi backend không trả role hợp lệ, giao diện admin đóng. Chế độ demo vẫn dùng repository mock dùng chung trong bộ nhớ, không phải ranh giới dữ liệu hay đăng nhập thật.
- Xuất Moodle escape text/đáp án/feedback thành văn bản trong trường HTML; markup hợp lệ cũ sẽ được hiển thị nguyên văn thay vì render. Phải thử import, ký tự đặc biệt và nội dung/định dạng mong muốn trên Moodle staging; chưa chứng minh hành vi sanitizer của Moodle. Không sửa PHP.
- Import XML legacy demo dùng chung validator (2 MiB, 200 câu, chặn DOCTYPE/ENTITY và hơn 20.000 dấu `<`); có thể từ chối XML hợp lệ phức tạp, vẫn parse trên main thread. Đường legacy không ghi khi đăng nhập thật; import thật dùng workflow theo môn. Giới hạn client không thay backend.
- ID login giữ chuỗi và giới hạn Long dương; auto-login lấy subject từ JWT đã được server chấp nhận để tránh làm tròn JSON, chỉ dùng làm tương quan/UI, không xác thực chữ ký ở client. Backend input/serialization và ID lớn cần test thật với Spring/DB.
- Dev Vite tắt CORS tùy ý và chỉ cho localhost, hostname preview cụ thể của sandbox và host bổ sung đã cấu hình qua `QBANK_DEV_ALLOWED_HOSTS`; `strictPort` tránh đổi port âm thầm. Đây không phải production server.
- CSP vẫn **Report-Only**, `connect-src 'self'` thay `wss:` toàn miền; cần cấu hình chính xác API/WebSocket khác origin nếu dùng. Hiện không có collector report-uri/report-to: theo dõi console/DevTools hoặc triển khai collector riêng trước khi enforce. Font và Bootstrap đã bundle self-hosted; vẫn còn script inline được hash và style `unsafe-inline`. Có snippet enforce **chỉ dành cho staging**, phải thử đầy đủ UI/API/SSE/WebSocket trên NGINX TLS staging, đánh giá font/Bootstrap và giảm unsafe-inline trước khi quyết định enforce. Không mặc định coi header này là chặn XSS.
- Test `test:vue-security` là jsdom; `tools/check-vue-security-browser.mjs` chạy Chromium UI với HTTP bị mock, đăng nhập A, tạo XML, logout và đăng nhập B không reload, kiểm XML/tên/nút tải, role lecturer và ID > 2^53. Không phải E2E Spring/Redis/Moodle, không phải test multi-browser hoặc bảo đảm mọi đường dữ liệu được cô lập.
- **WEB auth status — source WIP, chưa rollout:** active frontend source đã đổi sang access token trong memory + refresh HttpOnly cookie, dọn credential legacy mà không import/migrate chúng. Backend gate vẫn false nên legacy WEB contract còn được chấp nhận; chưa có Spring/Redis/MariaDB, HTTPS proxy hoặc browser E2E. Web Locks không có: refresh chỉ dùng shared localStorage replay key; thiếu Web Locks thì login/logout fail closed. Chưa bật gate hay production; AI fencing và provisioning hạ tầng vẫn là blockers.

### Công việc hoãn theo yêu cầu (không phải đã sửa)

- **Token web / race đa tab:** cookie migration đã có trong active source; chưa được triển khai và không thay đổi gate mặc định false. Không có client-only migration nào buộc code/tab cũ dừng chạy; cần kiểm thử nhiều tab/browser với Spring + Redis thật và cutover đồng bộ, gồm mất response, đóng/crash tab, storage bị chặn, session bị thu hồi và rollback. IDB prototype/lịch sử không còn là active auth path và không giải quyết XSS. Gate false đồng nghĩa backend vẫn chấp nhận legacy WEB contract; rủi ro/race cũ còn tồn tại với client/tab cũ cho đến cutover. Xem `cookie-web-session-wip.md` và `transactional-web-session-wip.md` (prototype/lịch sử).
- **AI claim fencing:** chưa đổi schema/migration hoặc worker khi chưa có MariaDB/Spring thực để kiểm chứng giao dịch và quyền. Cần token duy nhất cho mỗi claim, mọi chuyển trạng thái có điều kiện theo token, kiểm tuổi ngay trong UPDATE của sweeper, commit suggestions + terminal state trong cùng giao dịch, và xử lý cache/event sau commit có đối soát/outbox; kiểm thử với worker cũ chậm và worker mới chạy song song, crash, retry, cancel, và quyền DB. Chỉ kiểm status hoặc thêm Redis lease không đủ. Rủi ro vẫn hiện hữu.
- **Tích hợp thật:** sandbox hiện không có Docker, MariaDB native, bộ compiler/dependency Spring/Gradle hoạt động; không khẳng định compile hay chạy JUnit/integration backend. Cần môi trường CI/staging thật với MariaDB mục tiêu, Redis, Spring, worker và NGINX TLS; chạy migration/rollback, các case auth/refresh/2FA, import streaming, quota, worker fencing và phục hồi. Không thay các test đó bằng mock hay MariaDB WASM.
- Việc gọi các mục trên là "tính năng tương lai" **không làm mất rủi ro bảo mật**; cần xử lý hoặc có quyết định chấp nhận rủi ro rõ ràng trước khi đưa chức năng liên quan ra production.

### Kiểm tra tĩnh khi đồng bộ Flutter feature `a29120f64`

Đã giữ nguyên thay đổi giao diện feature. Qua đọc mã (chưa chạy Flutter/device), không nên coi các công tắc bảo mật mới là đã hoạt động: `biometricLockEnabled` chỉ được lưu, chưa thấy lời gọi `BiometricAuthService.authenticate` trước khi vào app; `ScreenSecurityService` gọi MethodChannel nhưng chưa thấy native handler tương ứng, và không thấy áp lại trạng thái khi khởi động; `isDeviceCompromised` hiện luôn trả false và kết quả tại splash không được sử dụng. Cần thiết kế hành vi fail-closed, hỗ trợ nền tảng và test trên thiết bị trước khi quảng bá các bảo vệ này. Không thay đổi chức năng/UI feature trong lần đồng bộ.
