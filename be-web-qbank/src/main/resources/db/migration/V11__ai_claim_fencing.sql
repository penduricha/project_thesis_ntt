-- ============================================================================================
-- V11 — migration Flyway, nguồn: sql/2026-12-01-ai-claim-fencing.sql
-- Chuyển từ script chạy tay sang schema có version ngày 2026-12-07.
-- ĐIỀU CHỈNH: ADD COLUMN -> ADD COLUMN IF NOT EXISTS (file gốc không idempotent, sẽ fail trên DB đã được DBA thêm cột thủ công).
-- Chạy tự động lúc ứng dụng khởi động (khi FLYWAY_ENABLED=true) hoặc bởi CI job db-migration.
-- Không sửa tay file này sau khi đã áp dụng ở môi trường thật: thêm migration mới.
-- ============================================================================================

-- MANUAL, maintenance-window migration. Backup and verify exact target schema first.
-- Stop ALL old workers and wait for them to exit before applying; never run mixed
-- versions: old workers do not check claim_token. MariaDB DDL implicitly commits.
-- Existing running jobs have no valid owner after shutdown; review/requeue or fail
-- them under operator control before starting the new worker (see deployment doc).
ALTER TABLE ntt_ai_tasks ADD COLUMN IF NOT EXISTS claim_token CHAR(36) NULL;
-- Separately grant UPDATE(claim_token) to the worker account on the *actual* schema
-- following DBA-reviewed existing column grants; do not execute a hard-coded GRANT.
