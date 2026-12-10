-- ============================================================================================
-- V5 — migration Flyway, nguồn: sql/2026-11-23-subject-lecturer-assignments.sql
-- Chuyển từ script chạy tay sang schema có version ngày 2026-12-07.
-- Chạy tự động lúc ứng dụng khởi động (khi FLYWAY_ENABLED=true) hoặc bởi CI job db-migration.
-- Không sửa tay file này sau khi đã áp dụng ở môi trường thật: thêm migration mới.
-- ============================================================================================

-- Manual migration, NOT run automatically. Apply only after backup and after
-- ntt_admins and ntt_subjects exist. Existing lecturers receive NO assignments.
-- This table alone does not enforce access: the temporary API barrier must remain
-- until every read/write path is scoped and tested with MariaDB and Spring.
CREATE TABLE IF NOT EXISTS ntt_subject_lecturers (
    admin_id BIGINT NOT NULL,
    subject_id BIGINT NOT NULL,
    assigned_by BIGINT NOT NULL,
    assigned_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (admin_id, subject_id),
    KEY ix_subject_lecturers_subject (subject_id, admin_id),
    CONSTRAINT fk_subject_lecturers_admin FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id),
    CONSTRAINT fk_subject_lecturers_subject FOREIGN KEY (subject_id) REFERENCES ntt_subjects (subject_id),
    CONSTRAINT fk_subject_lecturers_assigned_by FOREIGN KEY (assigned_by) REFERENCES ntt_admins (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
