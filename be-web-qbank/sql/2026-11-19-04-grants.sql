-- Least-privilege grants for the integrated deployment.
-- Create the named users with unique secrets before running these GRANT statements.
-- This file intentionally does not create users or embed passwords.
-- Default schema: ntt_university. Adjust the schema if MARIADB_DBS differs.

-- The backend applies application DML only. DDL is performed by DBA/migrations.
GRANT SELECT, INSERT, UPDATE, DELETE ON ntt_university.* TO 'ntt_s1'@'%';

-- AI worker access: no question, authentication, Moodle, or evaluation tables.
GRANT SELECT, INSERT ON ntt_university.ntt_ai_tasks TO 'ntt_s2'@'%';
GRANT SELECT ON ntt_university.ntt_issue_types TO 'ntt_s2'@'%';
GRANT UPDATE (status, claim_token, attempt_count, started_at, finished_at, error_code, error_message,
              result_json, raw_response, is_json_valid, model_name, model_digest,
              runtime_version, prompt_version, params_json, usage_json, inference_ms)
    ON ntt_university.ntt_ai_tasks TO 'ntt_s2'@'%';
GRANT SELECT, INSERT ON ntt_university.ntt_ai_suggestions TO 'ntt_s2'@'%';
FLUSH PRIVILEGES;

-- Verify after applying: SHOW GRANTS FOR 'ntt_s2'@'%';
-- The worker must not be able to SELECT/UPDATE ntt_questions or mutate task ownership/input fields.
