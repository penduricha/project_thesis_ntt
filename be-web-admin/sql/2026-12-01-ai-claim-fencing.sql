-- MANUAL, maintenance-window migration. Backup and verify exact target schema first.
-- Stop ALL old workers and wait for them to exit before applying; never run mixed
-- versions: old workers do not check claim_token. MariaDB DDL implicitly commits.
-- Existing running jobs have no valid owner after shutdown; review/requeue or fail
-- them under operator control before starting the new worker (see deployment doc).
ALTER TABLE ntt_ai_tasks ADD COLUMN claim_token CHAR(36) NULL;
-- Separately grant UPDATE(claim_token) to the worker account on the *actual* schema
-- following DBA-reviewed existing column grants; do not execute a hard-coded GRANT.
