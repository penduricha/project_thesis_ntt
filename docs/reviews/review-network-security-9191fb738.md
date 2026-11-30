# Review mạng, IP/port, giao thức và bảo mật

## Phạm vi

- Snapshot: nhánh `feature/apply-ui-project-thesis` trên GitHub, commit **`9191fb738a354c4a3ed6240f895a9a135c221541`** tại thời điểm fetch. Không review source project PHP.
- Đã rà tĩnh cấu hình Vue, Flutter, Spring Boot, NGINX, Compose và hai thư mục AI worker. Đây không phải pentest hay quan sát cấu hình máy chủ đang chạy. Mức ưu tiên P1/P2 dùng để xếp thứ tự, không phải CVSS.
- Không sửa source ứng dụng hoặc triển khai. Các ví dụ miền chỉ minh họa; không phải địa chỉ vận hành thực tế.

## Sơ đồ dự kiến

```text
Trình duyệt ---- HTTPS 443 ----> reverse proxy ---- HTTP nội bộ ----> Spring :8080
                   /api/web                          |
Flutter -------- HTTPS 443 ----> /api/mobile         +-- MariaDB :3306 (nội bộ)
                WSS 443 ------> /api/mobile/chat/ws  +-- Redis :6379 (nội bộ)
                                                   +-- AI worker :8082 (nội bộ)
                                                               |
                                                      HTTPS egress đến node AI
```

Thiết kế này cần DNS/chứng chỉ thật, firewall và quyền cụ thể; HTTP nội bộ chỉ hợp lý trên mạng tin cậy có kiểm soát. Nếu đi qua host/đường truyền không tin cậy, dùng TLS/mTLS giữa các dịch vụ. Không gửi chứng chỉ, token hoặc mật khẩu vào chat.

## Phát hiện P1 — xử lý trước demo Compose hoặc mở cho người dùng

### 1. Cùng biến `IP_ADDRESS` cho MariaDB và Redis nhưng Compose dùng hai host khác nhau

- [Compose backend:215–225](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L215-L225) và [worker:303–315](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L303-L315) đặt `IP_ADDRESS=mariadb`.
- [Spring backend:81–94](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/be-web-admin/src/main/resources/application.yaml#L81-L94) dùng `IP_ADDRESS` cho cả Redis lẫn JDBC; [worker:36–48](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/server-ai-worker/src/main/resources/application.yml#L36-L48) tương tự. `be-server-ai` cũng có cấu hình này.
- Theo cấu hình mặc định, app sẽ tìm Redis tại **`mariadb:6379`**, không phải service `redis:6379`; đăng nhập/session/queue có thể lỗi hoặc khởi động thất bại. Đã đối chiếu YAML bằng parser, **chưa chạy Compose**.

**Nên làm:** tách biến `MARIADB_HOST` và `REDIS_HOST` cho cả ba project; Compose lần lượt dùng `mariadb` và `redis`. Có cơ chế tương thích `IP_ADDRESS` cũ rõ ràng trong giai đoạn nâng cấp, không làm đổi môi trường đang chạy ngoài ý muốn. Test kết nối từ từng container và test khi Redis/DB mất riêng lẻ.

### 2. Port DB, Redis và worker được publish ra host

- [Compose:118–143](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L118-L143) publish `3308:3306` và dùng `root@%`; [169–190](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L169-L190) publish `6381:6379`, cho phép Redis không mật khẩu; [333–339](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L333-L339) publish worker `8086:8082`.
- `internal: true` của mạng Docker **không tự khóa cổng đã publish trên host**. Khả năng người ngoài truy cập thực tế phụ thuộc Docker và firewall. Worker vẫn yêu cầu internal token cho API; không kết luận ai cũng gọi API thành công.
- [`.env.example`:18–26,43–49](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/.env.example#L18-L49) chứa mật khẩu mẫu yếu; không thể coi đó là bí mật production.

**Nên làm:** bỏ publish DB/Redis/worker trên môi trường thật; khi debug cục bộ có thể bind `127.0.0.1` và vẫn xác minh firewall/IPv6. Cấp user MariaDB và Redis ACL riêng theo dịch vụ, mật khẩu ngẫu nhiên, không dùng root cho ứng dụng. Redis logical DB 1/2 chỉ tách namespace, không phải ranh giới bảo mật. Đưa secret vào hệ thống quản lý bí mật và rà/rotate secret thật từng lộ trong lịch sử.

### 3. AI worker chỉ nằm trong mạng `internal`, có thể không ra được Colab

[Compose:37–46](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L37-L46) đặt `data.internal: true`, trong khi [worker:300–302](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L300-L302) chỉ nối `data`. Mặc định mạng internal không cung cấp đường ra Internet bình thường, trong khi worker cần HTTPS tới node Ollama/Colab. Nếu không có egress proxy/đường ra được cấu hình ngoài Compose, AI có thể không kết nối. Chưa chạy container để xác nhận môi trường thực tế.

**Nên làm:** tạo mạng egress riêng có kiểm soát hoặc outbound proxy, giới hạn đích/port, giữ DB và Redis không publish. Test DNS, kết nối TLS và timeout **từ container worker**, không chỉ từ host. Tài liệu phải nêu rõ worker chính thức: Compose hiện build `server-ai-worker`, không phải `be-server-ai`.

### 4. HTTPS/WSS và khớp host/port chưa sẵn sàng cho môi trường thật

- [NGINX qbank:26–35](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/conf.d/qbank.conf#L26-L35) nghe HTTP `80`; [Compose:95–99](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/docker-compose.yml#L95-L99) map 5176/8085/8001 tới port đó và chưa bật 443. HTTP trên mạng có thể lộ mật khẩu, OTP và bearer token.
- [Flutter:71–92](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/app_mobile/lib/features/config/network/network_configuration.dart#L71-L92) kiểm tra HTTPS ở release; Android main manifest tắt cleartext, debug bật lại. Đó là điểm tốt nhưng không tạo TLS ở server. Mặc định `SPRING_PORT=8080` vẫn cần đổi nếu public HTTPS chạy 443.
- Ba host port cùng tới container port 80; NGINX chọn server theo host, không thể coi host port map khác nhau là ba `listen` tách biệt. Cấu hình ghi `localhost:5176` trong `server_name`; cần test DNS/Host thực tế, nhất là truy cập bằng IP. `X-Forwarded-Port $server_port` có thể là cổng nội bộ 80, không phải cổng ngoài.

**Nên làm:** triển khai FQDN và chứng chỉ hợp lệ; public `443`, redirect HTTP→HTTPS, WSS qua cùng host. Trỏ Vue tới `/api/web`, Flutter tới `https://<host>:443/api/mobile` (cấu hình port rõ). Kiểm tra certificate/hostname trên Android/iOS, không bypass TLS; chỉ bật HSTS sau khi xác nhận phạm vi domain/subdomain hỗ trợ HTTPS và rollback. Test DNS, `Host`, URL tuyệt đối và origin khi có proxy/LB.

### 5. WebSocket ticket có thể bị ghi vào access log

[Flutter socket:163–167](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/app_mobile/lib/features/chat/data/socket/chat_socket_service.dart#L163-L167) đưa ticket vào query; [NGINX log format:32–35](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/nginx.conf#L32-L35) ghi `$request` gồm query string. Ticket 32 byte, dùng một lần và TTL 30 giây làm giảm rủi ro, nhưng không nên lưu ticket trong log/proxy/APM; cách và thời điểm log thực tế cần kiểm tra.

**Nên làm:** redaction/không log query cho endpoint WS tại mọi proxy/APM, kể cả lỗi; có thể log `$request_method`, `$uri`, protocol và request ID thay vì `$request`, không log Authorization. Giữ TLS và vé một lần. Kiểm tra log bằng ticket kiểm thử (không dùng credential thật).

### 6. Proxy forwarded headers cần xác định rõ nguồn tin cậy

[proxy-common.conf:25–36](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/snippets/proxy-common.conf#L25-L36) dùng `$proxy_add_x_forwarded_for`, có thể giữ chuỗi header do client gửi; [Spring application.yaml:9–11](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/be-web-admin/src/main/resources/application.yaml#L9-L11) bật `forward-headers-strategy: native`. Hành vi IP cuối cùng còn phụ thuộc cấu hình trusted proxy của Tomcat và topology; chưa chứng minh khai thác thực tế.

**Nên làm:** tại edge trực tiếp, xóa/ghi đè forwarded headers không tin cậy bằng IP socket; nếu có CDN/LB phía trước, chỉ tin dải IP proxy được quản lý, cấu hình real-IP và trusted proxy chính xác. Không mở trực tiếp backend; xác minh IP audit/rate limit và header spoof từ bên ngoài, kể cả IPv6. CORS/Origin không thay cho xác thực.

## Phát hiện P2 — độ tin cậy và defense-in-depth

### NGINX chưa áp đúng limiter đăng nhập mobile

[Regex location](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/conf.d/qbank.conf#L75-L86) `/api/(web/admin|mobile)/(auth|login)` khớp login web, nhưng không khớp `/api/mobile/admin/auth/login` vì thiếu `/admin`; [Flutter login](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/app_mobile/lib/features/login/data/service/login_service.dart#L18) gọi đường dẫn này. Location API chung vẫn có limiter và backend có các kiểm soát riêng; không kết luận endpoint không có bất kỳ rate limit nào.

**Nên làm:** định nghĩa match đúng cho cả web/mobile, OTP/refresh theo chính sách riêng, test 429 trên route thực tế và tính đến NAT, IPv6, trusted proxy, khóa theo tài khoản. Xác minh ở cả server block admin.

### 7. NGINX WebSocket cấu hình `Connection` hai lần

[Location WS:51–72](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/conf.d/qbank.conf#L51-L72) khai `Connection: upgrade`, rồi include snippet có [`proxy_set_header Connection ""`](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/snippets/proxy-common.conf#L40-L43). `admin.conf` tương tự. Có cấu hình chồng chéo; chưa chạy NGINX hay handshake nên không khẳng định chat chắc chắn hỏng.

**Nên làm:** tách snippet chung khỏi phần Connection, dùng `map $http_upgrade` hoặc cấu hình rõ một lần cho WS. Test `nginx -T`, HTTP 101, Origin đúng/sai, vé hết hạn/đã dùng, ping/pong, reconnect và logout qua proxy thật. Thiết lập timeout WS/SSE theo thực tế, không chỉ nhìn comment.

### 8. CORS, CSP và client-side token

- [SecurityConfig](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/be-web-admin/src/main/java/com/example/be_web_admin/security/SecurityConfig.java#L83-L104) dùng allowed-origin-patterns, lọc `*` chính xác nhưng không tự bảo đảm mọi pattern được cấu hình là origin chính xác. [Chat origin list](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/be-web-admin/src/main/resources/application.yaml#L148-L168) mặc định chủ yếu HTTP dev; HTTPS web production phải cấu hình phù hợp. Mobile native không có Origin vẫn phải xác thực ticket.
- [NGINX security headers](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/snippets/security-headers.conf#L14-L22) khai CSP `default-src 'none'` ở server, nhưng location `/index.html` có `add_header Cache-Control` riêng ([qbank.conf:118–123](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/deploy/nginx/conf.d/qbank.conf#L118-L123)); quy tắc kế thừa `add_header` có thể làm mất headers server ở location đó. Nếu áp `default-src 'none'` cho SPA mà không điều chỉnh thì cũng có thể chặn script/font. Cần kiểm tra headers HTTP thật.
- Vue lưu access/refresh bearer tại [TokenLogin.js:63–88](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/qbank-console-vue3/src/auth/TokenLogin.js#L63-L88): XSS nếu xảy ra có thể đọc token, không phải bằng chứng hiện đã có XSS.

**Nên làm:** CORS và WS origin đúng FQDN/scheme/port, không wildcard rộng; fail-fast profile production nếu thiếu origin. Xây CSP riêng cho SPA, theo hash/nonce cho inline script; test trước khi enforce, bao gồm font/CDN và SSE/WSS. Xem xét BFF + HttpOnly/Secure/SameSite cookie và CSRF khi chuyển sang cookie. Không bật CSP mù quáng gây trắng trang.

### 9. Flutter và Vue: cấu hình dev khác release

- [Flutter `.env.example`](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/app_mobile/.env.example#L1-L35) dùng `10.0.2.2` cho Android emulator, `localhost` cho simulator/desktop và ví dụ LAN cho máy thật. `10.0.2.2` không phải địa chỉ host trên điện thoại thật. `.env` nằm trong app asset, dù Git ignore vẫn có thể trích xuất; không đặt password/API key/token trong đó. `NODEJS_*` và Basic Auth chỉ là cấu hình legacy; chưa thấy caller `requestNodeJS` khác trong `app_mobile/lib`, nên không kết luận Node service đang được dùng.
- [Vue config.js](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/qbank-console-vue3/src/config.js#L19-L33) mặc định `http://localhost:8080` nếu thiếu base URL. Trên trình duyệt người dùng, `localhost` là **máy người dùng**, không phải server. Docker build đã chỉ định `/api/web`, nhưng build khác có thể không.
- [vite.config.js](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/qbank-console-vue3/vite.config.js#L5-L21) mở dev server mọi host và CORS; chỉ dùng để dev trong môi trường tin cậy, không đưa Vite dev server lên Internet.

**Nên làm:** tách cấu hình dev/staging/release, production fail-fast với base URL chưa cấu hình/sai protocol, chỉ chứa thông tin công khai trong frontend; kiểm tra APK/AAB/manifest gộp và iOS trên thiết bị thật. Dùng HTTPS cho cả LAN thử nghiệm có dữ liệu thật, với chứng chỉ phù hợp.

### 10. Worker, kết nối nội bộ và quản trị node AI

[Worker `NodePool`](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/NodePool.java#L338-L362) yêu cầu HTTPS/443 và suffix allowlist; [OllamaClient](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/server-ai-worker/src/main/java/com/example/server_ai_worker/service/ai/OllamaClient.java#L53-L70) không theo redirect. Đây là các kiểm soát tốt nhưng suffix không tự chứng minh node được tổ chức tin cậy; node do bên khác kiểm soát có thể nhận dữ liệu câu hỏi nếu được cấu hình.

**Nên làm:** kiểm soát quyền đổi node, audit không chứa token/nội dung nhạy cảm, quy định dữ liệu được gửi Colab, allowlist đích thực tế và egress proxy, giới hạn response/timeout. Internal token chỉ xác thực, không mã hóa dữ liệu; dùng TLS/mTLS khi liên lạc qua mạng không tin cậy. Quản lý phiên bản, rotate token, loại bỏ worker kép hoặc làm rõ cái nào được deploy.

### 11. Session và khả năng phục hồi

[Auth recovery plan](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/docs/security/auth-recovery-plan.md) ghi rõ login recheck/fence và confirm-v2 còn thử nghiệm, recovery codes/takeover/sender-bound refresh chưa hoàn chỉnh. [SSE](https://github.com/penduricha/project_thesis_ntt/blob/9191fb738a354c4a3ed6240f895a9a135c221541/be-web-admin/src/main/java/com/example/be_web_admin/service/redis/impl/TwoFaEventServiceImpl.java) kiểm tra session nhưng vẫn có race check/send và registry local instance.

**Nên làm:** không coi TLS hay TOTP tự giải quyết replay/phiên bị đánh cắp; hoàn thiện idempotent/sender-bound refresh và recovery theo threat model, test DB–Redis outage/failover và lost response. SSE dùng như tín hiệu yêu cầu tải lại qua API, cân nhắc tương thích client và fan-out multi-instance.

## Kiểm tra trước triển khai

1. Trên môi trường disposable: build Compose, xác nhận DNS từng service, Redis/DB đúng host khác nhau; test worker egress, DB worker/backend có chia sẻ dữ liệu đúng thiết kế.
2. Từ máy ngoài mạng tin cậy: kiểm tra không truy cập được DB/Redis/worker; chỉ 443 (và 80 nếu dùng redirect) được public. Đừng quét host không được phép.
3. Kiểm tra TLS chain/hostname/expiry, redirect/HSTS, header thực tế, CORS và WS origin, forwarded-IP spoof, không có ticket/token trong logs.
4. Test Flutter release Android/iOS: kết nối HTTPS/WSS, cert sai/hết hạn bị từ chối, mạng rớt, resume, login/2FA/logout/reconnect; kiểm tra merged manifest, không để secret trong asset.
5. Test Vue production build dùng `/api/web`, demo mode tắt, CSP không chặn SPA, SSE qua proxy và không có token trong URL/log.
6. Test race/failure auth trên MariaDB + Redis thật trong staging; áp migration được duyệt, backup/restore, verify client cũ và không tuyên bố hoàn chỉnh khi test chưa đạt.

## Đã kiểm tra / chưa kiểm tra

- Đã fetch snapshot và phân tích cấu hình tĩnh; PyYAML xác nhận host DB/Redis và mạng Compose như mục 1–3.
- Đã chạy `npm run test:login`, `npm run test:enrollment-security`, `npm run check:syntax`: pass trên checkout cùng commit. Không chứng minh bảo mật network end-to-end.
- Không có Docker, NGINX, Java/JDK, Flutter hoặc MariaDB trong môi trường review: chưa chạy `nginx -t/-T`, Compose, TLS handshake, test thiết bị, quét cổng hay Spring integration. Không biết cấu hình thực tế ngoài repo và không đánh giá source PHP.
