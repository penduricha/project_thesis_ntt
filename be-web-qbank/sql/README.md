# `be-web-qbank/sql/` — thứ tự chạy và hiện trạng migration

Thư mục này **không** có công cụ migration tự động (Flyway/Liquibase). Schema là nguồn sự
thật do bạn quản lý; `application.yaml` mặc định `spring.jpa.hibernate.ddl-auto=validate`
từ bản này (trước là `update` — Hibernate tự ALTER theo entity, schema lệch dần so với script).

## Thứ tự áp dụng trên một database trống

| # | File | Việc |
|---|------|------|
| 1 | `2026-11-18-chat-tables.sql` | `ntt_chat_conversations`, `ntt_chat_members`, `ntt_chat_messages` |
| 2 | `2026-11-19-01-auth-drift-fix.sql` | Sửa drift enum/cột auth, thêm `ix_admin_role_status` |
| 3 | `2026-11-19-02-business-tables.sql` | Subjects, topics, issue types, questions, revisions, ai tasks/suggestions, moodle |
| 4 | `2026-11-19-03-eval-tables.sql` | `ntt_eval_*` |
| 5 | `2026-11-23-subject-lecturer-assignments.sql` | Phân công giảng viên theo môn |
| 6 | `2026-11-23-totp-enrollment-fences.sql` | Fence chống race khi kích hoạt 2FA |
| 7 | `2026-11-23-totp-confirm-receipts.sql` | Biên nhận xác nhận TOTP |
| 8 | `2026-11-23-totp-recovery-code-sets.sql` | Bộ mã dự phòng |
| 9 | `2026-11-14-totp-disable-events.sql` | Sự kiện tắt 2FA |
| 10 | `2026-11-23-answer-numbering-moodle-6-gia-tri.sql` | Chuẩn hoá cách đánh số đáp án |
| 11 | `2026-11-19-04-grants.sql` | Phân quyền `GRANT` cho user ứng dụng — **chạy cuối** |
| 12 | `2026-12-01-ai-claim-fencing.sql` | Cột fence cho claim task AI nhiều worker |
| 13 | `2026-12-07-account-status-activation.sql` | Bắt buộc trước khi bật login allow-list (BE-03) |

Số thứ tự trên là thứ tự **chạy**, không phải ngày trong tên file — hai file
`2026-11-14-*` và `2026-11-18-*` được thêm sau nhưng bảng của chúng phải tồn tại trước.
Toàn bộ script đều dùng `IF NOT EXISTS` / `IF EXISTS` nên chạy lại nhiều lần không hỏng.

## Seed và dữ liệu demo (KHÔNG phải migration)

* `2026-11-23-qbank-seed-500-cau.sql` — 500 câu hỏi demo. Chỉ nạp khi cần dữ liệu trình diễn;
  ứng dụng cũng có `QBankDataInitializer` (`app.seed.enabled=true`) tự bỏ qua nếu đã có dữ liệu.
* Chạy demo: `mariadb -h ... -u ... -p ntt_thesis < 2026-11-23-qbank-seed-500-cau.sql`

## Kiểm tra entity khớp DDL

```bash
python3 be-web-qbank/scripts/check-orm-mapping.py   # cần pyyaml
```
Script so cột/kiểu/enum giữa entity JPA và DDL trong thư mục này. Nó **đã được chạy trong CI**
(`Non-PHP checks` → bước `python3 be-web-qbank/scripts/check-orm-mapping.py`) nhưng **chưa kiểm
tra index/ràng buộc** — chỉ cột, kiểu, enum và cột NOT NULL.
Index đã khai trong DDL nay cũng được khai lại bằng `@Index` trong entity
(`Question`, `AiTask`, `AiSuggestion`, `Subject`, `Topic`, `Admin`, `QuestionRevision`,
`MoodleExchange`, `MoodleExchangeItem`) để `ddl-auto=update`/`create` không âm thầm tạo schema
thiếu index (BE-13).

## Việc còn nợ (đề xuất cho giai đoạn sau)

1. **Flyway/Liquibase**: đổi 13 file này thành `V1__baseline.sql`, `V2__...` và bật
   `spring.flyway.baseline-on-migrate=true`. Khi đó mới thật sự có học thuyết "schema versioned",
   `validate` được kiểm tự động, và CI dựng được DB từ đầu để chạy integration test.
2. **FULLTEXT index** cho `ntt_questions.content` — hiện tìm kiếm dùng `LIKE '%kw%'`
   nên quét toàn bảng khi dữ liệu lớn (BE-15).
3. `sql/` nên tách `sql/migration/` và `sql/seed/` khi chuyển sang Flyway.
