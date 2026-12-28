# Cấu hình mạng và bảo mật: dev và đường tới production

**Trạng thái:** các thay đổi hardening trong repo chưa được triển khai production. Chưa cấp chứng chỉ, chưa thay grants/schema trên volume hiện hữu, chưa cấu hình firewall và chưa có end-to-end runtime test cho production. Không tác động vào DB thật nếu chưa backup, staging và phê duyệt DBA.

**Base Compose là development-only, không sẵn sàng production.** NGINX HTTP chỉ chạy qua profile `dev-http`, bind loopback; `deploy/up.sh` chỉ chấp nhận `DEPLOYMENT_MODE=development`. Base Compose không publish DB/Redis/worker và không bật AI egress. Ứng dụng yêu cầu tài khoản DB riêng, hai Redis instance có secret khác nhau, và Hibernate mặc định `validate`. Không có Compose production/TLS đầy đủ trong repo.

## Thay đổi trong repo

- Backend, AI worker và Moodle dùng DB user riêng; không dùng MariaDB root từ ứng dụng. Local `deploy/up.sh` tạo grant DDL schema-scoped cho backend dev và grant table/column allow-list cho AI worker. Không dùng grant bootstrap của dev trong production. `MARIADB_ROOT_HOST=localhost` chỉ áp dụng cho volume mới; volume cũ cần DBA kiểm tra grants riêng.
- Backend Redis (`redis`) và AI Redis (`ai_redis`) là hai instance, volume, password và network khác nhau; Redis logical DB index không được coi là security boundary. Worker không nối mạng Redis backend.
- `data`, `ai_data`, `moodle_data` và `worker_api` là network internal. Backend ↔ worker RPC đi qua `worker_api`; AI worker không có Internet route mặc định. `docker-compose.ai-egress.yml` là opt-in nhưng chỉ thêm general bridge, không chặn đích/port và không phải firewall.
- NGINX `dev-http` profile bind cố định `127.0.0.1`; không TLS. Profile không chạy mặc định. Production cần TLS edge riêng, kiểm tra certificate, tất cả vhost, firewall và proxy trust; mẫu QBank không bao phủ toàn stack.
- Mobile server-side session/refresh lifetime là 7 ngày. Legacy mobile reservations cũ được cap xuống tối đa 7 ngày ở lần đăng nhập mobile tiếp theo; token không được gia hạn nhờ lần cap này.
- WebSocket ticket chứa expiry đã xác minh từ ACCESS JWT; TTL ticket không vượt token expiry, handshake kiểm tra lại và registry đóng socket tại token expiry. Cache-control `no-store` áp dụng auth responses; auto-access/refresh chỉ dùng POST. Auth POST body bị giới hạn 8 KiB trước parse; password/TOTP/device fields có max length riêng.
- `CHAT_WS_ALLOWED_ORIGINS` phải không rỗng và chỉ chứa origin HTTP(S) chính xác, không path/query/fragment. Wildcard tổng quát bị từ chối; `http://localhost:*` và `http://127.0.0.1:*` chỉ được bật khi *mọi* active profile đều là `dev`/`development`/`local`/`test`. Profile `prod`/`production` yêu cầu HTTPS origin chính xác.
- `ACTIVE` là trạng thái duy nhất được phép đăng nhập, dùng token và được tìm thấy trong chat/assignment. `PENDING`, `null`, `LOCKED`, `DISABLED` fail closed. Rà source không thấy endpoint/service chuyển `PENDING` sang `ACTIVE`; tài khoản mới mặc định `PENDING`, còn seed local được đặt `ACTIVE` tường minh. Không có auto-activation hay bulk update an toàn trong repo. Kích hoạt tài khoản thật cần quy trình operator/DBA được duyệt, rà từng account và kiểm thử ngoài ứng dụng trước rollout.
- Hibernate mặc định `validate`. Chỉ overlay `docker-compose.dev.yml` bật `update` cho local development. `validate` không tự tạo schema; chạy migrations trước.
- Login rate limiter lấy IP từ `X-Real-IP` chỉ khi TCP peer khớp chính xác địa chỉ NGINX được cấu hình (`APP_TRUSTED_PROXY_IPS`). NGINX ghi đè header; mọi peer khác dùng địa chỉ socket. Không trust arbitrary XFF.

Các thay đổi Java/Spring và Compose vẫn cần test/build/runtime validation; các mục ở đây mô tả code/config, không chứng minh production deployment an toàn.

## Proxy và địa chỉ người dùng

Cấu hình `proxy-common.conf` giả định NGINX **trực tiếp nhận kết nối client**, không phải sau CDN/LB. Nếu dùng CDN/LB thì `$remote_addr` mặc định là LB; không tin chuỗi XFF tùy ý. Trước tiên cấu hình NGINX `real_ip` với **đúng CIDR do nhà cung cấp công bố**, bật recursive phù hợp topology, firewall chỉ cho LB tới edge; sau đó test request từ client thật và header giả qua cả IPv4/IPv6. Với trusted proxy sai, audit và rate limit theo IP có thể sai. Không mở trực tiếp Spring.

`$server_port` là cổng nội bộ container nên không được coi là cổng public. Hiện proxy giữ `Host`/`X-Forwarded-Host` có cổng của request, bỏ `X-Forwarded-Port`; kiểm thử URL tuyệt đối và bảo đảm vhost chỉ nhận tên miền mong muốn. Nếu có TLS termination ở LB phải thiết kế `X-Forwarded-Proto` tin cậy riêng: `$scheme` ở NGINX phía sau LB có thể chỉ là `http`. Mẫu TLS bên dưới **không dùng được nguyên xi** cho topology đó.

Access log đã bỏ query, nhưng **error log của NGINX**, LB/CDN, APM và log khác vẫn có thể chứa request URI. Phải test và cấu hình redaction ở từng lớp, hạn chế quyền đọc và retention. Không ghi Authorization, refresh token, OTP hoặc ticket vào log; dùng dữ liệu kiểm thử không nhạy cảm.

## TLS cho một domain QBank — mẫu, chưa triển khai

`nginx/production/qbank.conf.example` là mẫu để một reverse proxy NGINX trực tiếp terminate HTTPS/WSS cho **một** FQDN; không tự động được nạp. Mẫu không cấu hình admin cũ hay các dịch vụ khác. Chỉ dùng sau khi:

1. Chọn FQDN thật, DNS và topology. Copy mẫu ra thư mục cấu hình riêng không chứa `conf.d` dev, thay **mọi** `qbank.example.invalid` bằng FQDN hợp lệ; không tự đưa input chưa kiểm tra vào config NGINX.
2. Cấp certificate chain hợp lệ + private key, mount read-only tại `/etc/nginx/certs/fullchain.pem` và `/etc/nginx/certs/privkey.pem`, đặt quyền đọc tối thiểu và có quy trình gia hạn/reload. Không commit key. Đừng dùng chứng chỉ tự ký/bỏ kiểm tra chứng chỉ cho client production.
3. Tạo cấu hình deployment riêng mount thư mục conf.d mới và certificates; publish 80/443, không publish các port HTTP dev. Mẫu dựa vào `nginx.conf`/snippets của repo. Đặt `APP_CORS_ALLOWED_ORIGINS` và `CHAT_WS_ALLOWED_ORIGINS` đúng HTTPS origin; Flutter release cấu hình protocol `https`, host FQDN, port `443`, prefix `/api/mobile`.
4. Chạy `nginx -t`, kiểm tra SNI/hostname, certificate chain/expiry, redirect 80→443, TLS 1.2/1.3 và WSS 101, CORS/WS origin; xác nhận firewall thực tế từ mạng ngoài. Kiểm tra cả client Android/iOS và chu kỳ gia hạn. Chỉ bật HSTS sau khi xác nhận tất cả domain liên quan và kế hoạch rollback.

Mẫu chưa được kiểm thử với NGINX SSL module/certificates trong môi trường hiện tại. Đường Spring↔worker trong Compose vẫn là HTTP trong mạng Docker; nếu qua host/mạng không tin cậy cần TLS/mTLS giữa dịch vụ.

## MariaDB và Redis — ranh giới hiện tại và công việc production

- Compose yêu cầu `BE_MARIADB_USERNAME/PASSWORD`, `AI_MARIADB_USERNAME/PASSWORD` và `MOODLE_DB_USER/PASS`; không có app fallback sang root. Root host bị hard-code `localhost` cho volume mới, và DB không publish port. **Volume cũ không được tự sửa:** `MARIADB_ROOT_HOST=localhost` không thu hồi `root@'%'`, quyền cũ hay đổi password. Backup, `SHOW GRANTS`, chuyển users trên staging và chỉ DBA mới được thu hồi grants cũ.
- `deploy/provision-db-users.sh bootstrap-dev` là local-only, tạo backend account với DDL giới hạn schema để `docker-compose.dev.yml` dùng `JPA_DDL_AUTO=update`, Moodle account riêng và AI user chưa có grants. Sau khi backend tạo schema local, `grant-ai` cấp quyền cụ thể theo bảng/cột. Không dùng bootstrap dev trên production; production DBA tạo user/secret theo quy trình riêng và áp `be-web-qbank/sql/2026-11-19-04-grants.sql` sau khi xác minh migration/schema.
- Hibernate defaults to `validate` trong `be-web-qbank`, `be-server-ai` và Compose; only the local dev overlay enables backend `update`. `validate` không tạo schema. Chạy migrations và kiểm tra entity/schema trên staging trước deploy; không dựa vào Hibernate để sửa production.
- Backend `redis` và worker `ai_redis` là các instance/networks/volumes/password khác nhau. Cả hai dùng user `default` với password trong instance riêng; Redis ACL theo key/command chưa được cấu hình. Nếu topology production gộp hoặc mở các instance, thiết kế ACL riêng, test key patterns, Pub/Sub, Lua, queue và outage; logical DB index không thay thế ACL.

## AI worker outbound

Base Compose nối `ai_worker` vào `ai_data` và internal `worker_api`; không có Internet gateway. `docker-compose.ai-egress.yml` là overlay **opt-in**, chỉ thêm bridge egress tổng quát, không giới hạn đích/port và không phải firewall. Không bật nếu chưa có egress gateway/firewall deny-by-default, chỉ cho DNS cần thiết và TCP/443 tới node được duyệt; chặn IP private/metadata nếu không cần; kiểm thử IPv4/IPv6, DNS rebinding và mọi route. Với Cloudflare tunnel, IP thay đổi: dùng proxy/gateway hiểu hostname/SNI hoặc giải pháp tương đương.

Active Compose worker `be-server-ai` hiện source-check suffix allowlist có hostname boundary, resolve một lần cho mỗi request, reject mọi RRset có address bị worker phân loại non-public (private, link-local, CGNAT, multicast, reserved/documentation ranges), rồi mở loopback CONNECT relay chỉ thử các IP đã kiểm tra trong cùng giới hạn connect timeout, trong khi JDK giữ hostname gốc cho TLS SNI/certificate validation. Redirect bị tắt. Đây là source-level DNS pinning/defense-in-depth, chưa build/test Java hoặc kiểm trên container thật; nó không thay firewall/egress ACL, pin chứng chỉ, kiểm tra vendor, hay test DNS/TLS và route IPv4/IPv6 trên deployment. Module `server-ai-worker/` là demo riêng, không phải service trong Compose tích hợp; mã demo đó chưa có DNS/IP pinning tương đương và không được đưa ra egress network nếu chưa bổ sung/test biện pháp tương tự.

Worker có thể gửi nội dung câu hỏi tới node AI; phê duyệt nhà cung cấp và phân loại dữ liệu trước. Sau khi dựng egress controls, kiểm tra DNS/TLS từ worker, xác nhận đích không được duyệt thất bại, timeout và phục hồi khi mạng gián đoạn. Egress overlay không phải production config.

## Xác minh và hạn chế

- `python3 deploy/tests/test_nginx_proxy.py /path/to/nginx` chạy NGINX thật với upstream HTTP và FastCGI giả trên loopback: `nginx -t`, header, XFF/Forwarded giả cho QBank và Moodle, FastCGI loại HTTP_PROXY, chặn file giả `.env.png`/CLI/Gruntfile, WebSocket handshake 101 Spring, rate limit mobile, access log không có ticket. Regex chặn trong Moodle và QBank đã được đặt trước regex phục vụ file tĩnh. Đây không phải test Moodle/PHP-FPM, Spring/Redis/TLS/production. Nếu dùng binary NGINX không có gzip module, đặt `NGINX_TEST_WITHOUT_GZIP=1`; test sẽ bỏ cấu hình gzip trong bản copy tạm.
- `node qbank-console-vue3/tools/check-network-config.mjs`; các test login, enrollment và build Vue có thể chạy bằng npm.
- Cần Docker Compose + JDK/Flutter/MariaDB/Redis thật để test đăng nhập, 2FA, chat và AI end-to-end; kiểm thử mất DB/Redis, reconnection, certificate sai, các đường mạng/firewall và config merge trước triển khai.
- QBank Vue và `fe_web_admin` hiện có source path cookie-based: access JWT chỉ trong bộ nhớ tab; refresh JWT dùng cookie `QBANK_WEB_REFRESH` `HttpOnly; SameSite=Strict` (path `/api/web/admin/auth/`, `Secure` production). Client dọn các key JWT legacy; QBank không nhập IDB session cũ. `WebCookieCsrfFilter` kiểm tra exact Origin trên mutation auth; refresh dùng idempotency/replay để xử lý mất response. Đây mới là source implementation, chưa có build/integration/browser/TLS verification. `APP_AUTH_COOKIE_WEB_REQUIRED` vẫn mặc định **false** để không khóa client/tab cũ; trong mode này client cũ vẫn có thể nhận refresh JWT trong JSON. Chỉ cân nhắc bật sau coordinated cutover và kiểm thử/rollback đầy đủ; xem `docs/reviews/cookie-web-session-wip.md`. Tài liệu `transactional-web-session-wip.md` và module IDB là prototype/lịch sử, không phải active runtime.

## Moodle chat sau khi hợp nhất feature

- Code plugin `local_nttchat` từ feature đã được giữ nguyên. Compose hiện **không** khởi chạy `local/nttchat/cli/ws_server.php` và vhost Moodle chưa proxy `/nttchat-ws`; không khẳng định WebSocket Moodle hoạt động trong stack này. Plugin mô tả cơ chế polling dự phòng, nhưng chưa kiểm thử Moodle runtime.
- Trước khi bật WS Moodle cần thiết kế service và mạng riêng, origin cụ thể, WSS, xác thực, Redis và proxy tin cậy; tránh publish cổng WS/Redis ra ngoài và không giả định Redis DB index là ranh giới bảo mật. Cấu hình ví dụ trong README plugin dùng host-local loopback, không thể copy nguyên xi vào Compose. Chưa triển khai hoặc sửa cấu hình thực tế.

## Auth/session controls in current source — still need runtime validation

- Mobile/web server-side session reservation TTL is seven days, matching the seven-day refresh JWT/Redis lifetime. The mobile `OPEN` Lua transition caps legacy 30-day reservation keys to at most seven days when a valid mobile login encounters the existing reservation; it does not mint or extend a token. The separate experimental takeover Lua caps its requested TTL at seven days and remains a primitive, not an endpoint.
- Auto access/refresh endpoints are POST-only. Refresh rotates state; old GET calls no longer map. Auth responses and one-use `/mobile/chat/ws-ticket` responses receive `Cache-Control: no-store` plus legacy no-cache headers. Frontend clients were changed to POST; test all shipped clients before rollout.
- Authentication POST bodies are limited to 8 KiB in Spring before MVC/Jackson parsing, including unknown-length/chunked requests. Login DTO password and TOTP fields have explicit maximum lengths (128/16 characters; mobile device/platform fields are capped too). NGINX dev vhosts and the QBank TLS example also cap auth request bodies to 8 KiB before proxying. Other ingress paths still need equivalent controls.
- `ClientIpResolver` accepts one numeric `X-Real-IP` only from an exact configured proxy peer in `APP_TRUSTED_PROXY_IPS`; NGINX overwrites the value with `$remote_addr`. Other peers ignore forwarded headers. Base Compose pins the NGINX edge IP. Behind CDN/LB, `$remote_addr` will be the upstream proxy unless NGINX `real_ip` is configured for that exact provider CIDR and origin access is locked down; never infer trusted addresses from arbitrary XFF.
- Login throttling combines NGINX edge limits with Redis reservations by resolved IP and admin account. Behind a shared upstream proxy, IP quotas can still aggregate users until the proxy topology is explicitly trusted and tested. Redis errors fail closed for the application limiter.
- WebSocket one-use tickets are bound to the verified ACCESS-token expiry; ticket TTL cannot authorize a handshake after that expiry. Established sockets are scheduled to close at token expiry and are revalidated on server sends/sweeps. The access expiry is five minutes; test close timing, refresh/reconnect behavior and multi-instance topology on real Spring/Redis/NGINX.
- Newly issued access/refresh JWTs are indexed in Redis by SHA-256 digest rather than stored as bearer strings. Previously stored raw-token records are lazily migrated only after their JWT/session has been validated; unused legacy records remain only until their existing short TTL expires. Refresh idempotency responses are AES-GCM encrypted with a purpose-derived key from `JWT_SECRET`; old plaintext replay entries are encrypted on the next valid retry and otherwise expire within ten minutes. Keep `JWT_SECRET` secret and back up/rotate it under the normal session invalidation plan.
- `ACTIVE` is the only login-eligible status; `PENDING`, `null`, `LOCKED` and `DISABLED` deny login and are excluded from auth/chat/assignment access. Source review found no endpoint/service that transitions `PENDING` to `ACTIVE`; new accounts default to `PENDING`, while local seed accounts are explicitly `ACTIVE`. There is no auto-activation or safe bulk update in this repo. Real account activation requires an approved, account-by-account operator/DBA process outside the application before rollout.
- Hibernate defaults to `validate`; local `docker-compose.dev.yml` alone opts backend into `update`. `validate` is not a migration runner. Ensure migrations are applied before startup.

The source and unit tests are not a substitute for container, browser, MariaDB/Redis, proxy-spoof, outage, and production topology tests. See the checklist below and do not treat this as a deployment approval.

## Quyết định topology hiện tại

Người dùng xác nhận **chưa triển khai** và dự kiến NGINX trực tiếp kết thúc TLS.
Điều này là đầu vào thiết kế, không có nghĩa firewall, WAF, DNS hay certificate đã
được cấp. Khi chọn VPS/provider và FQDN thật, cần triển khai trên staging trước:

1. Tường lửa/SG chỉ cho 80/443 công khai, quản trị SSH/VPN theo allowlist; test
   IPv4 và IPv6 từ mạng ngoài. Không publish Spring, worker, DB hay Redis; kiểm
   tra cả đường từ các container cùng mạng, không chỉ `ports:`. Thiết kế hạn chế
   egress cho worker riêng.
2. Dùng mẫu TLS QBank sau khi thay FQDN, cấp/gia hạn certificate thật, xác minh
   80→443, SNI, HTTPS/WSS, tên host lạ và quyền file. Mẫu chỉ là QBank, không cấu
   hình các vhost khác. WAF/DDoS vẫn cần giải pháp và quy tắc riêng, đo false
   positive và giới hạn trước khi enforcement; NGINX mặc định không phải WAF.
3. DBA provision DB users/grants từ migration `be-web-qbank/sql/2026-11-19-04-grants.sql` trên schema đúng, kiểm tra `SHOW GRANTS` và denied access, backup + thử restore trước chuyển đổi. Redis ACL command/key chưa được cài; base Compose dựa vào instance AI riêng, không chia Redis. Không sửa grants trên volume production khi chưa có phê duyệt.
4. Với NGINX trực tiếp, proxy ghi đè `X-Real-IP`/XFF. `ClientIpResolver` chỉ nhận `X-Real-IP` nếu TCP peer khớp chính xác `APP_TRUSTED_PROXY_IPS`; không bật `SERVER_FORWARD_HEADERS_STRATEGY=native` như cách thay thế. Nếu có CDN/LB, cấu hình NGINX `real_ip` chỉ tin CIDR đã xác minh và khóa origin; test giả mạo IPv4/IPv6, shared-NAT behavior, 429 và mọi đường bypass tới Spring.

### CSP QBank — thử enforce có kiểm soát, chưa bật production

- CSS Bootstrap và font Be Vietnam Pro được bundle từ dependency đã khóa trong npm lockfile, không còn lấy từ CDN/Google. Chính sách Report-Only giữ script theme inline bằng SHA-256; style vẫn cần `'unsafe-inline'`, nên CSP chưa phải bảo vệ toàn diện khỏi XSS. Hiện hai snippet có `connect-src 'self' ws: wss:` để không chặn socket same-origin trên các môi trường HTTP/TLS; `ws:`/`wss:` là allowlist theo scheme khá rộng, không phải cấu hình tối thiểu. Trước khi bật enforce production, thay chúng bằng nguồn WebSocket cùng host/port đã xác minh và kiểm thử các trình duyệt; API khác origin phải khai báo origin chính xác, không cho phép scheme toàn cục.
- Snippet `qbank-csp-enforce.conf.example` là ứng viên **opt-in cho staging**, chưa được include mặc định. Trên bản sao cấu hình staging, thay include `qbank-csp-report.conf` tại `location = /index.html` bằng include tới bản sao của snippet enforce (không include cả hai để tránh hiểu nhầm kết quả), chạy `nginx -t` trước reload; giữ cấu hình cũ để rollback. Đây không áp dụng cho Moodle hay mock admin.
- Hash phải khớp HTML đã build; `npm run test:vue-security` kiểm tra hash và parity của hai snippet. Test Chromium `tools/check-csp-browser.mjs` phục vụ bản build với header enforce được Playwright gắn và API mock, xác nhận theme, login, route settings/export, font và inline script bị chặn. Nó **không** thay test NGINX TLS thật hoặc tất cả tính năng/browser; test visual Bootstrap/font, upload, logout, 2FA, SSE/WebSocket, lỗi, dark mode, truy cập trực tiếp và rollback trước khi bật thật.
- Chưa cấu hình `report-uri`/`report-to` hoặc collector; kiểm tra DevTools/telemetry staging có kiểm soát, không gửi token/PII vào log báo cáo. Việc không có report không chứng minh không có vi phạm. Chính sách ở production vẫn Report-Only cho tới khi staging được duyệt.
