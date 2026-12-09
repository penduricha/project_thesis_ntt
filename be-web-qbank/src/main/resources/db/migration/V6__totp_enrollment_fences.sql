-- ============================================================================================
-- V6 — migration Flyway, nguồn: sql/2026-11-23-totp-enrollment-fences.sql
-- Chuyển từ script chạy tay sang schema có version ngày 2026-12-07.
-- ĐIỀU CHỈNH: thêm IF NOT EXISTS để chạy an toàn trên DB đã tồn tại bảng (DBA từng chạy tay file gốc).
-- Chạy tự động lúc ứng dụng khởi động (khi FLYWAY_ENABLED=true) hoặc bởi CI job db-migration.
-- Không sửa tay file này sau khi đã áp dụng ở môi trường thật: thêm migration mới.
-- ============================================================================================

-- PROPOSAL ONLY: review and test on an isolated MariaDB database before use.
-- This SQL file is not applied automatically. It creates no database and stores no TOTP secret.
-- The EnrollmentFence JPA mapping may create this table on a fresh development
-- database when ddl-auto=update; that is not a versioned migration and must not
-- replace an approved migration or validate existing schema on production.
-- Every activation and reconciliation must use the admin row lock before touching this table.
CREATE TABLE IF NOT EXISTS ntt_totp_enrollment_fences (
    admin_id BIGINT NOT NULL,
    generation CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    state VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    credential_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (admin_id, generation),
    CONSTRAINT fk_totp_enrollment_fence_admin FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id)
) ENGINE=InnoDB;

-- Do not prune fences or roll back this table while an old worker, Redis snapshot,
-- replica, backup or queued request can replay a generation. Define and test a
-- retention/restore policy first; dropping the table removes the replay fence.
