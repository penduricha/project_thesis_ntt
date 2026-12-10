-- ============================================================================================
-- V12 — migration Flyway, nguồn: sql/2026-12-07-account-status-activation.sql
-- Chuyển từ script chạy tay sang schema có version ngày 2026-12-07.
-- Chạy tự động lúc ứng dụng khởi động (khi FLYWAY_ENABLED=true) hoặc bởi CI job db-migration.
-- Không sửa tay file này sau khi đã áp dụng ở môi trường thật: thêm migration mới.
-- ============================================================================================

-- ============================================================================
-- 2026-12-07 — BE-03: cổng login chuyển sang ALLOW-LIST (chỉ ACTIVE được duyệt)
-- ----------------------------------------------------------------------------
-- Bối cảnh: Admin.isLoginAllowed() trước đây là deny-list
--   (accountStatus != LOCKED && != DISABLED) nên mọi tài khoản mang trạng thái
--   'PENDING' — hoặc cột bị NULL — đều đăng nhập bình thường. 2FA/OTP chưa xác
--   minh vẫn được coi là "đã kích hoạt".
--
-- Sau khi siết thành `accountStatus == ACTIVE`, mọi dòng chưa ACTIVE sẽ bị khoá.
-- Vì vậy PHẢI chạy script này TRƯỚC khi khởi động bản backend mới.
--
-- Cách chạy (kiểu thủ công như các script khác trong thư mục sql/):
--   mariadb -h "$MARIADB_HOST" -P "$MARIADB_PORT" -u "$MARIADB_USER" -p"$MARIADB_PASSWORD" \
--           "$MARIADB_DBS" < be-web-qbank/sql/2026-12-07-account-status-activation.sql
--
-- Idempotent: chạy lại nhiều lần không sao.
-- ============================================================================

-- 0) Hiện trạng trước khi sửa (để lưu vào hồ sơ đồ án).
SELECT account_status, COUNT(*) AS so_tai_khoan
FROM ntt_admins
GROUP BY account_status;

-- 1) Kích hoạt các tài khoản PENDING đang tồn tại.
--    Dự án CHƯA có luồng tự đăng ký: admin chỉ được tạo bởi DataInitializer
--    (đã gán ACTIVE) hoặc bởi DBA. Nên 'PENDING' ở đây là giá trị mặc định cũ của
--    schema, không phải "đang chờ người dùng xác minh OTP".
--    KHÔNG đụng vào LOCKED (khoá do nhập sai nhiều lần) và DISABLED (vô hiệu hoá):
--    đó là hai trạng thái an toàn, phải do admin gỡ bằng nghiệp vụ.
UPDATE ntt_admins
SET account_status = 'ACTIVE'
WHERE account_status = 'PENDING'
   OR account_status IS NULL;

-- 2) DEFAULT mới khớp mặc định của entity (Admin.accountStatus = AccountStatus.ACTIVE),
--    để dòng INSERT thủ công không âm thầm tạo tài khoản không login được.
ALTER TABLE ntt_admins
    ALTER COLUMN account_status SET DEFAULT 'ACTIVE';

-- 3) Bảo vệ chống hồi quy: cột không được NULL (enum đã NOT NULL sau
--    2026-11-19-01-auth-drift-fix.sql; lập lại để an toàn nếu DB dựng từ bản cũ).
ALTER TABLE ntt_admins
    MODIFY COLUMN account_status ENUM ('PENDING', 'ACTIVE', 'LOCKED', 'DISABLED')
    NOT NULL DEFAULT 'ACTIVE';

-- 4) Xác minh: phải ra 0 dòng.
SELECT admin_id, account_status
FROM ntt_admins
WHERE account_status <> 'ACTIVE'
  AND account_status NOT IN ('LOCKED', 'DISABLED');

-- ============================================================================
-- ROLLBACK (chỉ khi buộc phải chạy backend cũ trở lại):
--   ALTER TABLE ntt_admins
--       MODIFY COLUMN account_status ENUM ('PENDING','ACTIVE','LOCKED','DISABLED')
--       NOT NULL DEFAULT 'PENDING';
--   Lưu ý: rollback schema KHÔNG mở được cổng login — phải git revert Admin.java.
-- ============================================================================
