# Hardening 5 nhóm ATTT — WIP, chưa đủ điều kiện production

## 1. Moodle WebSocket

Đã chuyển bước chống replay **từ bộ nhớ tiến trình sang Redis chung**: `get_ws_ticket` chỉ trả vé sau khi ghi hash của vé với NX/TTL; server kiểm chữ ký/hạn rồi tiêu thụ khóa Redis bằng Lua atomic. Nếu không cấp/tiêu thụ được qua Redis thì từ chối. Token nguyên văn không lưu trong Redis key. Việc này chặn replay giữa các process cùng Redis đối với bản ghi đã tiêu thụ khi Redis giữ đúng trạng thái. Không phải sự bảo đảm exactly-once xuyên Redis failover, restore snapshot cũ hoặc replica mất ghi; bản sao cũ có thể phục hồi key đã tiêu thụ. Cần kiểm chứng durability/failover, ACL cho `SET`, `GET`, `DEL`, `EVAL` và key mới, đồng hồ, hiệu năng và network thực.

**Còn blocker quan trọng:** chưa ràng buộc xác thực WS với trạng thái session Moodle authoritative ở thời điểm kết nối; vé chưa dùng vẫn có thể được dùng sau logout/khóa trong TTL, và lệnh kick pub/sub có thể bị mất/không tới. Đặc biệt, Redis có thể gián đoạn giữa Moodle và Redis trong khi WS vẫn nhận sự kiện. Chưa đóng các kết nối bị ảnh hưởng trong mọi tình huống outage. **Không bật WS cho production hoặc coi việc đổi replay là bản vá hoàn chỉnh.** Cần thiết kế, triển khai và test revocation có trạng thái authoritative, thứ tự revoke/issue/consume, logout/suspend/xóa/hết hạn, mất kết nối một chiều, blackhole, Redis restart/failover và theo dõi connection đang mở. Xác định các session backend Moodle (file/DB/Redis) và hành vi event trước khi chọn nguồn sự thật; Pub/Sub không thay nguồn revoke bền vững.

Rollout trên staging phải dừng và drain **toàn bộ server WS cũ** trước khi nâng cấp đồng bộ Moodle web và WS CLI, vô hiệu vé cũ/đợi TTL, rồi khởi động bản mới; server cũ không tham gia consume Redis và có thể nhận vé mới nhiều lần. Server mới từ chối vé bản web cũ không đăng ký. Rollback phải dừng WS và thu hồi/chờ hết các vé trước khi bật phiên bản cũ; không chạy lẫn. Đồng bộ cấu hình Redis host, database, prefix, secret và ACL giữa web/WS; Redis không sẵn sàng sẽ làm việc cấp/xác thực thất bại, client có đường polling dự phòng nhưng cần test thực. Không xóa key/volume hay thay cấu hình production tự động.

**Đã chạy:** PHP-WASM lint các file thay đổi; `test_moodle_ws_ticket_mock.php` chạy PHP-WASM với Redis giả; Lua thực trích từ source chạy trên Redis 6.2.14 cô lập với tám Redis client — đúng một consume thành công. Không đồng nhất hai test này với PHP phpredis/WS thực. Đã bổ sung `test_moodle_ws_ticket_store.py` cho CI dùng tám **process PHP** và Redis thật, kiểm replay/outage ở tầng store, nhưng chưa chạy được ở sandbox không có PHP native/ext-redis. Nó cũng không kiểm hai WebSocket server hay logout. Bắt buộc chạy thêm E2E Moodle/WS nhiều process và fault injection trước bất kỳ rollout nào.

## 2. Bí mật và Git history

Đã gỡ 3 JWT-shaped literal khỏi file mẫu tracked và gỡ log chứa response xác thực tại trang test. Điều này **không thu hồi** token hay xóa lịch sử; trang test cũ vẫn dùng localStorage, chỉ dành thử nghiệm và không nên public. Thêm `check_tracked_jwts.py` và test/CI: scan hình dạng JWT có giới hạn trên source custom tracked, chỉ báo đường dẫn/dòng, không in giá trị. Có `check_notebook_credentials.py` cũ cho pattern literal notebook; cả hai không phải secret scanner đầy đủ.

Quét chọn lọc các phiên bản trên ancestry HEAD của bốn file được nêu: mỗi file `be-web-admin/api-test.txt` và `templates/accessTokenLogin.html` có 1 phiên bản lịch sử mang chỉ báo JWT; mỗi notebook `test_llm.ipynb` và `fix_error_quiz.ipynb` có 1 trong 2 phiên bản mang literal token theo pattern notebook. Không kiểm mọi branch/tag, file, dạng secret, output build, log hay hiệu lực credential. Chủ sở hữu phải xác minh riêng và thu hồi/rotate tại nhà phát hành nếu credential từng là thật, kiểm nhật ký và session liên quan; sau đó mới lập kế hoạch xử lý lịch sử/các clone. Không dán secret vào chat hay CI.

## 3. Hạ tầng và CSP staging

Thêm `deploy/make_qbank_staging_config.py` để tạo **file mới** từ mẫu direct-TLS QBank với đúng FQDN staging và CSP enforce; từ chối FQDN không hợp lệ, không ghi đè file, không triển khai/reload, không tạo TLS key, DNS, firewall, tài khoản hoặc grant. Chạy ví dụ:

```bash
python3 deploy/make_qbank_staging_config.py \
  --fqdn staging.example.com --output /path/to/new-staging-conf/qbank.conf
```

Thay FQDN và đường dẫn bằng staging thật. Trước khi dùng: cô lập staging, cấp certificate hợp lệ, cấu hình upstream/snippets và DNS, rà file sinh, chạy `nginx -t` với config staging rồi mới reload có kiểm soát. Chỉ chọn domain staging, không trỏ vào production. Xác minh HTTPS/WSS, origin chính xác, chain/SNI, CSP và các chức năng trên browser, log không chứa ticket, rollback, renewal; test firewall IPv4/IPv6 từ bên ngoài và bên trong mạng container. Script không chứng minh các điều này.

Đã kiểm tra generator bằng unit test và CSP enforcement candidate trên bản build Vue trong Chromium với HTTP/API mock, không phải NGINX/certificate/staging thật. Các bước DB least-privilege, Redis ACL, migration versioned và backup/restore yêu cầu topology/thông tin quyền và người vận hành, chưa thực hiện. Theo `deploy/NETWORK-SECURITY.md`: tạo user riêng, migration account tách khỏi runtime, thiết lập grants theo quan sát thực và thử staging; `ddl-auto=validate` chỉ sau khi schema/migration sẵn sàng. Không tự thay volume hay cấp quyền production.

## 4. XSS và phiên web

Thêm kiểm thử browser giao diện Vue thật ở màn search với dữ liệu câu hỏi/keyword chứa HTML sự kiện; kiểm tra payload hiển thị như text và không tạo nút DOM độc hại, marker không chạy. Đã chạy thành công với Chromium + Vite + HTTP mock; kiểm XML export/session switching đã có tiếp tục pass. Chạy thêm test icon/jsdom, XML escaping và build. Bản build Vue cũng được test với CSP candidate enforce được gắn vào response bởi Playwright, kiểm inline script bị chặn; đây không thay test ingress staging, XSS mọi màn, browser khác hay Moodle.

Không thay IndexedDB bằng BFF/cookie hay thay gate client cũ: thay đổi này cần thiết kế CSRF/rotation/logout và tương thích server/client. IndexedDB vẫn JavaScript-readable, CSP report-only vẫn là production default; xem `transactional-web-session-wip.md`.

## 5. Role/IDOR

Giữ nguyên barrier ADMIN. Đã thêm `QbankAdminBarrierHttpTest`: kiểm SecurityConfig filter chain qua MockMvc với principal giả (anonymous/LECTURER/ADMIN) ở các route ID mẫu. Không kiểm JWT thật, Redis, MariaDB, transaction, ownership hoặc tính đầy đủ route; chưa chạy được JUnit trong sandbox thiếu JDK/Gradle dependency. Các test `SubjectScopeTest`, `ScopedEndpointsTest` trước đó kiểm logic với mock, không thay integration. Chưa mở lecturer. Cần test integration trên MariaDB/Spring/Redis thực với hai lecturer thuộc môn khác nhau, admin và tài khoản bị khóa, ID đoán được ở read/write/import/export/AI/chat/mobile; test revoke assignment trong các transaction đồng thời.

## Trạng thái kiểm thử

- Đã chạy local: PHP-WASM lint và fake-store; Redis 6.2.14 với Lua trích từ source; Python JWT scan/tests và staging generator; `npm run test:vue-security`, `test:icon-security`, `npm run build`; Chromium với Vue dev + mock HTTP và bản build + CSP response mock.
- CI commit `6311edcb9`: job frontend của run `47100071836` pass, gồm test store Redis với 8 process PHP, scan, generator và browser XSS/CSP mock; redis-session-integration pass. Moodle UI `47100071257` và Compose smoke `47100070679` pass. AI unit lần đầu lỗi tải dependency HTTP 429, chạy lại thành công. Backend-unit thất bại cả hai lượt; log đầy đủ không tải được trong sandbox, chưa xác định nguyên nhân và chưa khẳng định JUnit mới pass. Workflow đã bổ sung annotation chẩn đoán cho lần chạy kế tiếp.
- Chưa test live logout/WS, Redis fault/failover end-to-end, staging TLS/firewall/ACL/DB hoặc ownership integration; không khẳng định các phần đó đã pass.
