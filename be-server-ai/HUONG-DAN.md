# be-server-ai (Server 2 — AI Worker tích hợp MariaDB + Redis cho qbank-console-vue3)

`be-server-ai` là dịch vụ AI Worker **tích hợp chính thức** (dựa trên lõi `server-ai-worker`),
chỉ hoạt động **nội bộ server-to-server** phía sau `be-web-qbank` để phục vụ `qbank-console-vue3`.

> **Phân tách vai trò hai module (Phương án 1):**
> - **`be-server-ai/`** *(module này)*: bản tích hợp production nối chung MariaDB `ntt_university` (3 bảng ER v4: `ntt_ai_tasks`, `ntt_ai_suggestions`, `ntt_issue_types`) và Redis DB 2 (`ai:queue:*`, `ai:task:*`, `ai:cache:nl:*`, `ai:node:*`). Đã gỡ toàn bộ bảng/API/trang HTML demo (`ntt_demo_*`, `demo-eval.html`, `node-colab.html`, `/tasks/burst`).
> - **`server-ai-worker/`**: project **demo độc lập** kết nối Google Colab ↔ local chạy LLM và chạy bộ đánh giá/thử thách (1.000 + 2.000 câu tổng hợp) trên CSDL cô lập `ntt_demo_llm`.

*(Lưu ý: gói Java nội bộ vẫn giữ `com.example.server_ai_worker` để dễ đối chiếu/đồng bộ bản vá với `server-ai-worker`.)*

## 1. Kiến trúc & tính năng chính

- **Tích hợp MariaDB (`ntt_university`)**:
  - Đọc/ghi trực tiếp 3 bảng `ntt_ai_tasks` (hỗ trợ `claim_token` fencing chống stale worker qua `AiTaskCommitter`), `ntt_ai_suggestions`, `ntt_issue_types`.
  - Mặc định `JPA_DDL_AUTO=validate` — yêu cầu áp dụng trước các migration trong `be-web-qbank/src/main/resources/db/migration/` (bao gồm `V11__ai_claim_fencing.sql`).
  - Không còn entity `ntt_demo_*` nên không sinh bảng rác vào CSDL chính.
- **Tích hợp Redis (DB 2 mặc định)**:
  - Dùng `StringRedisTemplate` trực tiếp (`ai:task:*`, `ai:cache:nl:*`, `ai:node:*`, `ai:pending-recovery:*`), không tạo keyspace `Set` thừa từ `@RedisHash`.
- **Bảo mật fail-closed**:
  - Mọi endpoint `/api/web/ai/**` yêu cầu header `X-Internal-Token` khớp `AI_INTERNAL_TOKEN` (so sánh constant-time, từ chối JWT người dùng).
  - Không mở cổng public trong `deploy/docker-compose.yml`; quản trị viên cấu hình node Colab trực tiếp trong **`qbank-console-vue3` → Cài đặt LLM** (đi qua proxy `ROLE_ADMIN` tại `be-web-qbank`: `/api/web/admin/ai/nodes/**`).
- **Mạng egress ra Colab**:
  - Trong `deploy/docker-compose.yml`, container `ai_worker` gắn vào mạng `data` (gọi MariaDB/Redis, nhận request từ `be-web-qbank`, cách ly khỏi `nginx`) và mạng `ai_egress` (cho phép outbound HTTPS tới `https://*.trycloudflare.com`).

## 2. Chạy cục bộ

1. Sao chép `.env.example` thành `.env` trong `be-server-ai/` và điền thông số MariaDB (`ntt_university`), Redis (DB 2) và `AI_INTERNAL_TOKEN` (giống `be-web-qbank`, tối thiểu 16 ký tự):
   ```bash
   cp .env.example .env
   ```
2. Đảm bảo đã chạy đầy đủ SQL migrations trong `be-web-qbank/src/main/resources/db/migration/` (gồm `V11__ai_claim_fencing.sql`).
3. Khởi động dịch vụ:
   ```bash
   ./gradlew bootRun
   ```
4. Chạy unit test:
   ```bash
   ./gradlew test --no-daemon
   ```

## 3. Endpoint nội bộ (chỉ `be-web-qbank` gọi kèm `X-Internal-Token`)

- `POST /api/web/ai/tasks` — tạo tác vụ `question_check` hoặc `nl_search` (bắt buộc `createdBy > 0`).
- `GET /api/web/ai/tasks`, `GET /api/web/ai/tasks/{id}`, `GET /api/web/ai/tasks/{id}/status` — truy vấn tác vụ.
- `GET /api/web/ai/issue-types`, `GET /api/web/ai/overview` — danh mục nhãn lỗi & tổng quan worker.
- `GET /api/web/ai/nodes`, `PUT /api/web/ai/nodes/{name}`, `DELETE /api/web/ai/nodes/{name}`, `POST /api/web/ai/nodes/check` — quản lý 5 slot `colab-1..colab-5` trong `NodePool` (không bao giờ trả token về client).
