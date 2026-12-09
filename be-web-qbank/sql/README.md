# `be-web-qbank/sql/` — migration đã chuyển sang Flyway, ở đây chỉ còn ops + seed

**Từ 2026-12-07, schema sống ở [`src/main/resources/db/migration/`](../src/main/resources/db/migration)**
với version `V1` … `V12`, chạy bằng Flyway. Thư mục `sql/` chỉ còn hai thứ **không bao giờ**
được đưa vào migration:

| Đường dẫn | Vì sao không phải migration |
|-----------|------------------------------|
| `ops/grants.sql` | Tạo user + `GRANT` + `FLUSH PRIVILEGES`. Tài khoản ứng dụng được cấp **có chủ đích không có quyền DDL** (đó là lý do `ddl-auto=update` fail — BE-11). Đưa vào Flyway thì Flyway cũng fail theo, và password placeholder (`CHANGE_ME_*`) sẽ bị commit như một migration. Đây là script DBA chạy tay, **sau** migration. |
| `seed/qbank-seed-500-cau.sql` | 500 câu hỏi demo (700 KB). `QBankDataInitializer` (`APP_SEED_ENABLED=true`) làm việc tương đương và tự bỏ qua nếu đã có dữ liệu. |

## Chuỗi migration

| Version | Bảng / việc | Nguồn cũ (sql/) | Điều chỉnh khi chuyển |
|---------|-------------|-----------------|----------------------|
| `V1__baseline_auth_tables.sql` | 7 bảng xác thực | **không có** + `2026-11-19-01-auth-drift-fix.sql` | Viết mới từ entity + gộp drift-fix |
| `V2__chat_tables.sql` | 3 bảng chat | `2026-11-18-chat-tables.sql` | — |
| `V3__business_tables.sql` | 10 bảng nghiệp vụ + 2 trigger | `2026-11-19-02-business-tables.sql` | bỏ `DELIMITER $$` |
| `V4__eval_tables.sql` | 4 bảng thực nghiệm | `2026-11-19-03-eval-tables.sql` | — |
| `V5__subject_lecturer_assignments.sql` | `ntt_subject_lecturers` | `2026-11-23-subject-lecturer-assignments.sql` | — |
| `V6__totp_enrollment_fences.sql` | `ntt_totp_enrollment_fences` | `2026-11-23-totp-enrollment-fences.sql` | thêm `IF NOT EXISTS` |
| `V7__totp_confirm_receipts.sql` | `ntt_totp_confirm_receipts` | `2026-11-23-totp-confirm-receipts.sql` | thêm `IF NOT EXISTS` |
| `V8__totp_recovery_code_sets.sql` | `ntt_totp_recovery_sets`, `_codes` | `2026-11-23-totp-recovery-code-sets.sql` | — |
| `V9__auth_event_varchar.sql` | `event_type` → VARCHAR(30) | `2026-11-14-totp-disable-events.sql` | — |
| `V10__moodle_answer_numbering.sql` | enum 6 giá trị | `2026-11-23-answer-numbering-moodle-6-gia-tri.sql` | — |
| `V11__ai_claim_fencing.sql` | `ntt_ai_tasks.claim_token` | `2026-12-01-ai-claim-fencing.sql` | `ADD COLUMN IF NOT EXISTS` |
| `V12__account_status_activation.sql` | backfill `ACTIVE` + DEFAULT (BE-03) | `2026-12-07-account-status-activation.sql` | — |

Hai file `2026-11-23-totp-*.sql` và `2026-12-01-ai-claim-fencing.sql` **trước đây không
idempotent** (`CREATE TABLE` / `ADD COLUMN` không điều kiện) dù README cũ khẳng định ngược lại.
Chạy trên database đã được DBA áp tay là fail — nay đã sửa, và `check-migrations.py` chặn tái phạm.

## Chạy migration

```bash
# Cách 1 — khi khởi động ứng dụng (chỉ khả dụng nếu tài khoản DB có quyền DDL):
FLYWAY_ENABLED=true java -jar be-web-qbank.jar

# Cách 2 — DBA chạy tay. File V không còn DELIMITER nên client thường cũng chạy được:
for f in be-web-qbank/src/main/resources/db/migration/V*.sql; do
  mariadb -h "$MARIADB_HOST" -P "$MARIADB_PORT" -u "$MARIADB_USER" -p "$MARIADB_DBS" < "$f"
done
# (cách này KHÔNG ghi flyway_schema_history; ứng dụng sẽ baselineFromMigrate nên vẫn nhận chuỗi)

# Cách 3 — CI: workflow "Database migration (MariaDB)" dựng database trống bằng mariadb:11.4
# rồi chạy SchemaMigrationFromEmptyTest (Flyway API) và in bảng/trigger/history.
```

`application.yaml`: `spring.flyway.enabled=${FLYWAY_ENABLED:false}`, `baseline-on-migrate=true`,
`baseline-version=0`, `clean-disabled=true`. Mặc định **false** có lý do quyền hạn ở trên —
production chạy Cách 2, dev database mới chạy Cách 1.

### Database đã có schema (production/staging)

Flyway chưa tồn tại ở đó, nên lần chạy đầu nó tạo `flyway_schema_history`. Với
`baseline-on-migrate=true` + `baseline-version=0`, Flyway **áp dụng cả V1..V12** lên database ấy.
Điều đó chỉ an toàn vì mọi migration dùng `IF NOT EXISTS` / `ADD INDEX IF NOT EXISTS` — nghĩa là
V1…V11 là no-op, còn V12 thì **có thật** (backfill `account_status`) và đó chính xác là những gì
BE-03 yêu cầu. Rủi ro còn lại: nếu prod lệch so với baseline V1 (thừa/thiếu cột), Flyway **không**
phát hiện — `IF NOT EXISTS` im lặng bỏ qua. Bắt buộc đối chiếu trước:

```bash
mysqldump --no-data <db> | grep -A40 'CREATE TABLE `ntt_admins`'   # so với V1
```

## Kiểm tra tự động

```bash
python3 be-web-qbank/scripts/check-orm-mapping.py   # entity JPA  <-> DDL (25 entity)
python3 be-web-qbank/scripts/check-migrations.py    # chuẩn chuỗi migration (idempotent, không DELIMITER/GRANT, đủ bảng, FK đúng thứ tự)
```

Cả hai chạy trong CI `Non-PHP checks`. `check-orm-mapping.py` từ bản này đọc
`db/migration/` thay vì `sql/`, và mở rộng thêm **7 bảng auth + 3 bảng chat** (trước chỉ quét
`model/jpa/{qbank,ai,moodle,eval}` — nên V1 vừa viết đã được kiểm thật bằng static phân tích:
25/25 entity khớp DDL). Nó vẫn **không** kiểm index/ràng buộc — chỉ cột, kiểu, enum, NOT NULL.

`SchemaMigrationFromEmptyTest` là kiểm **động** duy nhất: nó assert chuỗi V1..V12 chạy trên
database trống, chạy lần hai là no-op, có 29 bảng, 2 trigger `ntt_questions`, `answer_numbering`
đủ 6 giá trị, `event_type` là VARCHAR(30), `account_status` DEFAULT `ACTIVE`,
`ntt_ai_tasks.claim_token` tồn tại. Test tự `clean()` nên nó chặn tên database không phải
loại disposable.

## Việc còn nợ

1. **`ddl-auto=validate` chưa được chứng minh bằng boot thật** trên database dựng từ migration
   (cần Redis + secrets). Việc này nên làm lúc dựng staging, kèm so sánh `SHOW CREATE TABLE`
   với bản dump hiện tại.
2. **FULLTEXT index** cho `ntt_questions` — tìm kiếm vẫn `LIKE '%kw%'` quét toàn bảng (BE-15).
   Thêm là một migration `V13__...`, không sửa file cũ.
3. **`baseline` cho production**: nếu muốn lịch sử bắt đầu từ hiện tại thay vì áp lại V1..V11,
   chạy `flyway baseline -baselineVersion=12` rồi tắt `baseline-on-migrate`. Chỉ làm khi đã đối
   chiếu `mysqldump --no-data` xong.
4. Migration của **`be-server-ai`** dùng chung database: nó đọc cùng schema, không có migration
   riêng — đừng thêm `db/migration` thứ hai.
