# be-server-ai (AI worker tích hợp MariaDB + Redis cho QBank)

`be-server-ai` là worker server-to-server nằm sau `be-web-qbank`. Đây là module Compose tích hợp; không gộp với `server-ai-worker/`, vốn là demo độc lập.

## 1. Ranh giới và quyền

- **MariaDB:** dùng riêng `AI_MARIADB_USERNAME` / `AI_MARIADB_PASSWORD`; không chạy bằng `root`. Worker đọc/ghi các task, đọc `ntt_issue_types`, và thêm `ntt_ai_suggestions`. DBA phải áp quyền tối thiểu từ `be-web-qbank/sql/2026-11-19-04-grants.sql` sau khi kiểm tra schema thật; các migration (gồm `2026-12-01-ai-claim-fencing.sql`) phải được áp trước khi worker chạy.
- **Redis:** Compose cấp hẳn instance/volume/password riêng `ai_redis`, không dùng Redis session/auth của backend. Worker hiện có quyền trên instance AI chuyên dụng; **Redis ACL command/key scope chưa cấu hình**, nên không nối instance này vào Redis dùng chung trong production. `REDIS_DBS` chỉ là namespace, không phải biên bảo mật.
- **Mạng:** AI worker chỉ ở `ai_data` và mạng `worker_api` internal. Backend gọi worker qua `worker_api`; worker không thể truy cập backend Redis và không có Internet egress trong base Compose.
- `docker-compose.ai-egress.yml` là tùy chọn opt-in, nhưng chỉ thêm bridge egress tổng quát, không giới hạn hostname/port. Không bật nếu chưa có egress gateway/firewall deny-by-default đã được kiểm thử.
- `NodePool` chỉ nhận HTTPS node thuộc suffix allowlist có ranh giới hostname. Trước mỗi request, `OllamaClient` resolve DNS một lần, fail closed nếu RRset có IP bị worker phân loại non-public (private, link-local, CGNAT, multicast, reserved/documentation ranges), rồi dùng loopback CONNECT relay chỉ thử các IP đã duyệt (trong một giới hạn connect timeout); JDK vẫn thấy hostname gốc cho TLS SNI/certificate validation. Không theo redirect. Đây là defense-in-depth, chưa thay thế egress firewall, kiểm tra cấu hình nhà cung cấp hoặc test DNS/TLS từ container; build/test Java hiện chưa xác minh trong sandbox. Demo tách biệt `server-ai-worker/` chưa có lớp pinning này và không nên chạy với egress nếu chưa được harden riêng.
- `JPA_DDL_AUTO` mặc định `validate`; schema do migration/DBA quản lý. Không cấp DDL cho worker và không đặt `update` trên dữ liệu dùng thật.
- Mọi endpoint `/api/web/ai/**` yêu cầu `X-Internal-Token` đúng; token chỉ server-to-server, không gửi trình duyệt. Internal token không mã hóa lưu lượng — chỉ dùng trên mạng tin cậy hoặc bổ sung TLS/mTLS nếu rời ranh giới tin cậy.

`deploy/up.sh` chỉ bootstrap tài khoản/grants development cục bộ: backend nhận DDL giới hạn schema trên DB bỏ đi, sau đó AI account được giới hạn theo bảng/cột. Không dùng bootstrap dev làm quy trình production. DB volume cũ cần DBA kiểm tra quyền hiện hữu; thay `MARIADB_ROOT_HOST` không thu hồi grants cũ.

## 2. Chạy cục bộ

1. Tạo DB user riêng `ntt_s2` hoặc tên khác, secret ngẫu nhiên riêng, và chỉ áp grant worker cần thiết. Không dùng `root`.
2. Chạy Redis riêng cho AI (hoặc user ACL đã thử đủ lệnh/key/channel). Không chỉ dựa vào DB index để tách quyền.
3. Sao chép `.env.example` thành `.env`; điền DB username/password, Redis username/password, `AI_INTERNAL_TOKEN` (ít nhất 32 byte ngẫu nhiên; tạo bằng `openssl rand -hex 32`) và URL node nếu cần. Dùng cùng token tại backend, nhưng không gửi cho trình duyệt. Startup guard bắt buộc credential DB/Redis và internal token ở mọi profile; không commit `.env`.
4. Đảm bảo đã áp đủ SQL migrations trong `be-web-qbank/sql/` trước khi khởi động.
5. Chạy bằng JDK 17+ và kiểm thử:
   ```bash
   ./gradlew bootRun
   ./gradlew test --no-daemon
   ```

Để chạy toàn bộ stack local, dùng `bash deploy/up.sh`; helper kiểm tra `DEPLOYMENT_MODE=development`, bind HTTP NGINX vào loopback, provision tài khoản dev và giữ AI worker không có Internet egress. Không dùng base Compose/profile `dev-http` như cấu hình production.

## 3. Endpoint nội bộ

Chỉ `be-web-qbank` gọi kèm `X-Internal-Token`:

- `POST /api/web/ai/tasks` — tạo `question_check` hoặc `nl_search` (bắt buộc `createdBy > 0`).
- `GET /api/web/ai/tasks`, `GET /api/web/ai/tasks/{id}`, `GET /api/web/ai/tasks/{id}/status` — truy vấn tác vụ.
- `GET /api/web/ai/issue-types`, `GET /api/web/ai/overview` — danh mục nhãn lỗi và tình trạng worker.
- Các route quản lý node AI chỉ được gọi qua proxy `ROLE_ADMIN` ở `be-web-qbank`; worker không trả token node cho client.

Trước khi public hệ thống, kiểm tra grants bằng `SHOW GRANTS`, thử các thao tác bị cấm, test Redis tách biệt, network deny-by-default, secrets, TLS và runtime trên staging. Source/config review không thay thế các kiểm thử này.
