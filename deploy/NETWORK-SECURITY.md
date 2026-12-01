# Cấu hình mạng và bảo mật: dev và đường tới production

**Trạng thái:** Compose mặc định vẫn là môi trường phát triển, **không sẵn sàng production**. Chưa deploy, chưa cấp chứng chỉ, chưa cấp quyền CSDL, chưa cấu hình firewall hay thay đổi volume hiện hữu. Không thực hiện các bước có tác động tới CSDL thật khi chưa có backup, staging và phê duyệt.

**Cập nhật WIP:** worker Compose tích hợp hiện dùng cùng `MARIADB_DBS` với backend; dữ liệu trong database demo cũ không tự di chuyển. `fe_web_admin` đã được khôi phục từ source lịch sử nhưng chưa xác minh session/2FA với backend mới; không public admin cũ hoặc bật web auth gate cho đến khi hoàn tất audit và E2E. AI fencing, web/mobile session atomicity và các kiểm soát production vẫn chưa xong. Xem `docs/reviews/remediation-non-php-wip.md`.

## Thay đổi trong repo

- `MARIADB_HOST` và `REDIS_HOST` độc lập trong cả ba project Spring. Nếu hai biến mới chưa được cấu hình, `IP_ADDRESS` cũ vẫn được dùng; worker vẫn có mặc định `127.0.0.1`. Compose gán lần lượt `mariadb` và `redis`.
- Compose cơ sở không publish port MariaDB, Redis, AI worker hay Spring. HTTP NGINX dev mặc định bind `127.0.0.1`. Phải đặt mật khẩu Redis; `.env.example` không chứa mật khẩu mẫu, seed mặc định tắt. Tên miền `qbank.local` và `admin.local` cần được ánh xạ về host trong môi trường dev; NGINX chọn hostname chứ không phân biệt server block theo host port. Không truy cập bằng `localhost`/IP và kỳ vọng tự chọn qbank/admin.
- Nếu cần debug từ **chính host**: `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.debug.yml up -d`. Overlay bind các cổng DB/Redis/worker vào loopback; kiểm tra firewall và phiên bản Docker, không dùng overlay trong production.
- `CHAT_WS_ALLOWED_ORIGINS` cấu hình danh sách origin WebSocket, ví dụ `https://qbank.example.org`. `APP_CORS_ALLOWED_ORIGINS` cấu hình CORS HTTP riêng của backend web: chỉ nhận origin chính xác, mục có `*` bị bỏ; danh sách rỗng không mở lại localhost. Chú ý cấu hình WS và CORS của AI worker vẫn dùng origin patterns: người vận hành phải cấu hình các origin cụ thể, không dùng wildcard. CORS/Origin không thay authorization. Thay đổi CORS backend web chưa được chạy JUnit/Spring thật.
- Log truy cập NGINX không ghi query string, Referer hay X-Forwarded-For từ client. NGINX ghi đè XFF bằng `$remote_addr`, xóa `Forwarded` cho proxy QBank/admin và PHP-FPM Moodle; WS Spring chỉ có một `Connection: upgrade`. Login web/mobile có location rate-limit. CSP của QBank đang ở chế độ **Report-Only**, không ngăn XSS.
- Vue production mặc định dùng `/api/web`; URL tuyệt đối chỉ được HTTPS và không chứa userinfo/query/fragment. Production từ chối khởi động khi `VITE_DEMO_MODE=true`; dùng dev server nếu cần chế độ demo. Các kiểm tra này thực hiện khi ứng dụng khởi tạo, không phải xác minh ở bước compile.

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

## MariaDB và Redis production — công việc còn lại

- **Compose dev vẫn fallback vào user `root` và `MARIADB_ROOT_HOST=%`. Không dùng cấu hình này trong production.** Có thể chỉ định `BE_MARIADB_USERNAME`/`BE_MARIADB_PASSWORD` và `AI_MARIADB_USERNAME`/`AI_MARIADB_PASSWORD` riêng; người quản trị phải provision user, credential và grant tương ứng từ trước. Mật khẩu root có thể tách qua `MARIADB_ROOT_PASSWORD`.
- Với volume MariaDB mới, `MARIADB_ROOT_HOST=localhost` tránh tạo `root@%`; đây chỉ là biến khởi tạo, **không thu hồi user/quyền hay thay mật khẩu trên volume đã tồn tại**. Backup, tạo tài khoản ứng dụng riêng theo từng database, cấp DML tối thiểu được kiểm thử, migration thực hiện bằng tài khoản có quyền phù hợp; chuyển client, xác minh, rồi DBA mới xem xét thu hồi tài khoản/quyền cũ. Moodle có cấu hình và nhu cầu DB riêng, không tự thay đổi ở đây.
- Đặt `APP_SEED_ENABLED=false`, rà soát schema/migrations và chạy `JPA_DDL_AUTO=validate`, `AI_JPA_DDL_AUTO=validate` sau khi schema sẵn sàng. `validate` không tự tạo schema; không áp lên dữ liệu thật khi chưa test. Tạo secret ngẫu nhiên khác nhau, quản lý/rotate ngoài repo; biến môi trường vẫn có thể lộ với người có quyền Docker.
- Redis hiện yêu cầu password nhưng dùng chung user `default`: **chưa có Redis ACL tách dịch vụ**. Logical DB không phải ranh giới bảo mật. Cần thiết kế ACL/key pattern và quyền lệnh dựa trên các chức năng thật, test session, Pub/Sub, Lua, queue và outage trước khi áp production. Xác minh port từ bên ngoài và kiểm soát Docker host/IPv6.

## AI worker outbound

Mạng `data` mặc định internal; worker có thể không gọi được Colab. `docker-compose.ai-egress.yml` là overlay **opt-in**, gắn thêm bridge egress; bridge này **không giới hạn đích/port** và không phải firewall. Không bật cho production cho đến khi người vận hành thiết lập egress gateway/firewall có chính sách deny-by-default, chỉ cho DNS cần thiết và TCP/443 tới node AI được duyệt, không cho IP private/metadata nếu không cần, và test cả IPv4/IPv6/DNS rebinding. Với Cloudflare tunnel, IP thay đổi: dùng gateway/proxy có khả năng kiểm soát hostname/SNI hoặc giải pháp egress tương đương, không giả định suffix trong app là một firewall.

Chỉ khi đã cấu hình kiểm soát nói trên mới thêm `-f deploy/docker-compose.ai-egress.yml` vào lệnh Compose. Test DNS/TLS từ worker và thử đích không được phép phải thất bại; kiểm tra kết quả API AI, timeout và hồi phục khi mạng ngắt. Lưu ý node AI có thể nhận dữ liệu câu hỏi: duyệt nhà cung cấp và phân loại dữ liệu trước.

## Xác minh và hạn chế

- `python3 deploy/tests/test_nginx_proxy.py /path/to/nginx` chạy NGINX thật với upstream HTTP và FastCGI giả trên loopback: `nginx -t`, header, XFF/Forwarded giả cho QBank và Moodle, FastCGI loại HTTP_PROXY, chặn file giả `.env.png`/CLI/Gruntfile, WebSocket handshake 101 Spring, rate limit mobile, access log không có ticket. Regex chặn trong Moodle và QBank đã được đặt trước regex phục vụ file tĩnh. Đây không phải test Moodle/PHP-FPM, Spring/Redis/TLS/production. Nếu dùng binary NGINX không có gzip module, đặt `NGINX_TEST_WITHOUT_GZIP=1`; test sẽ bỏ cấu hình gzip trong bản copy tạm.
- `node qbank-console-vue3/tools/check-network-config.mjs`; các test login, enrollment và build Vue có thể chạy bằng npm.
- Cần Docker Compose + JDK/Flutter/MariaDB/Redis thật để test đăng nhập, 2FA, chat và AI end-to-end; kiểm thử mất DB/Redis, reconnection, certificate sai, các đường mạng/firewall và config merge trước triển khai.
- QBank Vue mặc định lưu cặp token trong IndexedDB, vẫn đọc được bằng JavaScript cùng origin và có thể bị lộ khi XSS; key `localStorage` của client cũ không tự bị xóa hay thu hồi. Chuyển sang cookie `HttpOnly; Secure; SameSite`/BFF cần thiết kế lại backend và chống CSRF, rotation, logout và test mất response, không chỉ đổi cờ. Gate client cũ vẫn mặc định tắt; xem `docs/reviews/transactional-web-session-wip.md` trước mọi rollout. Các prototype auth/recovery/DB–Redis trước đó chưa được chứng minh hoàn chỉnh.

## Moodle chat sau khi hợp nhất feature

- Code plugin `local_nttchat` từ feature đã được giữ nguyên. Compose hiện **không** khởi chạy `local/nttchat/cli/ws_server.php` và vhost Moodle chưa proxy `/nttchat-ws`; không khẳng định WebSocket Moodle hoạt động trong stack này. Plugin mô tả cơ chế polling dự phòng, nhưng chưa kiểm thử Moodle runtime.
- Trước khi bật WS Moodle cần thiết kế service và mạng riêng, origin cụ thể, WSS, xác thực, Redis và proxy tin cậy; tránh publish cổng WS/Redis ra ngoài và không giả định Redis DB index là ranh giới bảo mật. Cấu hình ví dụ trong README plugin dùng host-local loopback, không thể copy nguyên xi vào Compose. Chưa triển khai hoặc sửa cấu hình thực tế.

## WIP: giới hạn request và IP proxy

- Trên vhost QBank và admin dev, và mẫu TLS QBank, NGINX giới hạn body import ở
  16 MiB trước khi chuyển tới Spring (bao gồm body streaming/chunked khi NGINX
  buffer); giới hạn chung còn 32 MiB. Cần áp dụng cùng chính sách tại **mọi**
  ingress khác. Spring giờ cũng giới hạn body import ở 16 MiB sau xác thực và
  trước JSON parsing, kể cả Content-Length không xác định; các route khác không
  được bảo vệ bởi giới hạn này. NGINX chặn sớm hơn; vẫn cần chặn đường bypass
  bằng firewall/mạng. Test chunked đã chạy với NGINX và upstream giả; chưa test
  bộ lọc Spring thực tế hoặc TLS. Giới hạn byte khác giới hạn
  2 MiB ký tự ở service và có thể cần điều chỉnh sau test dữ liệu thực.
- Sau xác thực JWT, filter QBank cấp quota Redis theo admin + hành động, mỗi phút:
  import 5, AI check 20, danh sách/tìm kiếm 120, ghi câu hỏi khác 60. 429 có
  `Retry-After`; Redis lỗi là 503. Import đồng thời tối đa 2 **trên mỗi JVM**,
  không phải giới hạn chung nhiều instance và không giới hạn queue AI tồn đọng.
  Chỉ bảo vệ các route được liệt kê, không thay WAF hay quota cho toàn API.
  Tune dựa trên tải, test nhiều người dùng và nhiều replica; theo dõi 429/503,
  độ sâu queue và latency, không tự động retry import vì có thể commit từng dòng.
- Spring mặc định `SERVER_FORWARD_HEADERS_STRATEGY=none`: bỏ qua XFF. Sau NGINX,
  audit và bộ giới hạn login theo peer sẽ thấy IP proxy và nhiều người dùng có
  thể chung bucket 300/phút. Đừng chỉ bật `native`: Spring/Tomcat phải chỉ tin
  **địa chỉ proxy cụ thể**, không mặc định tin dải private chung Docker. Cần
  topology/cấu hình RemoteIpValve và CIDR cụ thể, firewall chặn mọi đường tới
  Spring từ client và container không tin cậy, rồi test giả header IPv4/IPv6.
  Nếu có CDN/LB, cấu hình NGINX real_ip chỉ tin CIDR đã xác minh và khóa origin
  chỉ cho LB truy cập; không áp một cấu hình proxy chung cho mọi topology.
- Login web/mobile trả 429 + `Retry-After` khi giới hạn tài khoản từ service;
  payload `LOCKED` cũ vẫn giữ. Các bộ đếm theo tài khoản có thể bị lợi dụng gây
  gián đoạn, chưa được thiết kế lại. Kiểm tra tương thích mọi client trước rollout,
  nhất là Flutter chưa chạy test và frontend admin mock. NGINX có thể tự trả 429
  khác payload khi bucket theo IP đầy.
- 429/413 là từ chối; client không lặp lại tự động. Khi nhận `Retry-After`, đợi
  ít nhất số giây được chỉ định trước khi người dùng thử lại; không retry liên tục
  khi 503, dùng backoff/jitter cho các lượt đọc phù hợp. Với import timeout hoặc
  lỗi không xác định kết quả, đối chiếu các dòng đã ghi trước khi quyết định thử lại.
  Import có budget 15 giây tính từ khi bắt đầu service: không bắt đầu transaction
  cho dòng tiếp theo sau budget, trả `IMPORT_TIME_BUDGET`, kèm các dòng đã commit.
  Đây không phải hard deadline: không dừng JDBC/transaction đang chạy, không bao gồm
  thời gian nhận/parse body, không bảo đảm hoàn tất trong 15 giây. Proxy/read timeout
  không có nghĩa backend đã hủy xử lý; semaphore có thể giữ đến khi request kết thúc.
  Filter buffer tối đa 16 MiB cộng overhead cho mỗi import, tối đa 2 import/JVM;
  phải kiểm thử heap, client chậm, chunked và disconnect với Tomcat thật.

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
3. Provision DB users/grants và Redis ACL ngoài repo dựa trên quan sát lệnh/key
   thực tế; backup + thử restore trước chuyển đổi. Tắt `default` và quyền cũ sau
   khi mọi client đã chuyển/test, không thay trực tiếp volume production. Rotate
   token bị lộ tại nhà phát hành và rà soát log; không đăng token vào hội thoại.
4. Với NGINX trực tiếp, nó ghi đè XFF bằng peer thực; Spring vẫn mặc định không
   tin XFF. Nếu cần IP thật trong Spring, cấu hình RemoteIpValve chỉ tin IP/CIDR
   NGINX cụ thể và xác minh không có container/client nào giả được nguồn tin cậy.
   Giám sát chia sẻ bucket, 429 và thông số NAT trước khi thay giới hạn login.

### CSP QBank — thử enforce có kiểm soát, chưa bật production

- CSS Bootstrap và font Be Vietnam Pro được bundle từ dependency đã khóa trong npm lockfile, không còn lấy từ CDN/Google. Chính sách Report-Only giữ script theme inline bằng SHA-256; style vẫn cần `'unsafe-inline'`, nên CSP chưa phải bảo vệ toàn diện khỏi XSS. `connect-src 'self'` giả định API cùng origin; nếu cần API/SSE/WebSocket khác origin, thêm **origin chính xác** và kiểm thử, không thêm `wss:` toàn bộ.
- Snippet `qbank-csp-enforce.conf.example` là ứng viên **opt-in cho staging**, chưa được include mặc định. Trên bản sao cấu hình staging, thay include `qbank-csp-report.conf` tại `location = /index.html` bằng include tới bản sao của snippet enforce (không include cả hai để tránh hiểu nhầm kết quả), chạy `nginx -t` trước reload; giữ cấu hình cũ để rollback. Đây không áp dụng cho Moodle hay mock admin.
- Hash phải khớp HTML đã build; `npm run test:vue-security` kiểm tra hash và parity của hai snippet. Test Chromium `tools/check-csp-browser.mjs` phục vụ bản build với header enforce được Playwright gắn và API mock, xác nhận theme, login, route settings/export, font và inline script bị chặn. Nó **không** thay test NGINX TLS thật hoặc tất cả tính năng/browser; test visual Bootstrap/font, upload, logout, 2FA, SSE/WebSocket, lỗi, dark mode, truy cập trực tiếp và rollback trước khi bật thật.
- Chưa cấu hình `report-uri`/`report-to` hoặc collector; kiểm tra DevTools/telemetry staging có kiểm soát, không gửi token/PII vào log báo cáo. Việc không có report không chứng minh không có vi phạm. Chính sách ở production vẫn Report-Only cho tới khi staging được duyệt.
