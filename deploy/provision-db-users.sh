#!/usr/bin/env bash
# Local-development account bootstrap only. Production grants must be created by a DBA.
# bootstrap-dev grants schema-scoped DDL to the backend only on a disposable local DB;
# grant-ai applies the integrated worker's table/column allow-list after schema creation.
set -euo pipefail
cd "$(dirname "$0")"

fail() { echo "✗ $*" >&2; exit 1; }
[[ -f .env ]] || fail "Missing deploy/.env"
mode="${1:-}"
[[ "$mode" == "check" || "$mode" == "bootstrap-dev" || "$mode" == "grant-ai" ]] || \
  fail "Usage: bash deploy/provision-db-users.sh check|bootstrap-dev|grant-ai"

get_env() {
  local key="$1" line
  line="$(grep -E "^${key}=" .env | head -n 1 || true)"
  printf '%s' "${line#*=}"
}
valid_name() { [[ "$1" =~ ^[A-Za-z0-9_]{1,32}$ ]]; }
valid_secret() { [[ "$1" =~ ^[A-Za-z0-9_-]{24,128}$ ]]; }
lower_name() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }

# Compose gives exported shell variables precedence over deploy/.env. Reject mismatches
# so the users provisioned through the local socket exactly match the app credentials.
for key in DEPLOYMENT_MODE MARIADB_ROOT_PASSWORD MARIADB_DBS \
           BE_MARIADB_USERNAME BE_MARIADB_PASSWORD AI_MARIADB_USERNAME AI_MARIADB_PASSWORD \
           MOODLE_DB_NAME MOODLE_DB_USER MOODLE_DB_PASS REDIS_PASSWORD AI_REDIS_PASSWORD; do
  if printenv "$key" >/dev/null 2>&1; then
    [[ "$(printenv "$key")" == "$(get_env "$key")" ]] || \
      fail "Exported $key differs from deploy/.env; unset it or make the values identical."
  fi
done

file_mode="$(get_env DEPLOYMENT_MODE)"
[[ "$file_mode" == "development" ]] || fail "DB bootstrap is development-only; set DEPLOYMENT_MODE=development in deploy/.env."
[[ -z "${DEPLOYMENT_MODE:-}" || "$DEPLOYMENT_MODE" == "development" ]] || \
  fail "This script refuses DEPLOYMENT_MODE=$DEPLOYMENT_MODE."

root_password="$(get_env MARIADB_ROOT_PASSWORD)"
db="$(get_env MARIADB_DBS)"; db="${db:-ntt_university}"
be_user="$(get_env BE_MARIADB_USERNAME)"
be_password="$(get_env BE_MARIADB_PASSWORD)"
ai_user="$(get_env AI_MARIADB_USERNAME)"
ai_password="$(get_env AI_MARIADB_PASSWORD)"
moodle_db="$(get_env MOODLE_DB_NAME)"; moodle_db="${moodle_db:-moodle_503}"
moodle_user="$(get_env MOODLE_DB_USER)"
moodle_password="$(get_env MOODLE_DB_PASS)"
redis_password="$(get_env REDIS_PASSWORD)"
ai_redis_password="$(get_env AI_REDIS_PASSWORD)"

valid_name "$db" || fail "MARIADB_DBS must contain only letters, digits, and underscores"
valid_name "$moodle_db" || fail "MOODLE_DB_NAME must contain only letters, digits, and underscores"
[[ "$db" != "$moodle_db" ]] || fail "MARIADB_DBS and MOODLE_DB_NAME must be different schemas."
for name in "$be_user" "$ai_user" "$moodle_user"; do
  valid_name "$name" || fail "Application DB usernames must contain only letters, digits, and underscores (1-32 chars)."
  [[ "$(lower_name "$name")" != "root" ]] || fail "Application DB accounts must never be named root."
done
be_user_lower="$(lower_name "$be_user")"
ai_user_lower="$(lower_name "$ai_user")"
moodle_user_lower="$(lower_name "$moodle_user")"
[[ "$be_user_lower" != "$ai_user_lower" && "$be_user_lower" != "$moodle_user_lower" \
   && "$ai_user_lower" != "$moodle_user_lower" ]] || \
  fail "Backend, AI worker, and Moodle must use three distinct DB usernames (case-insensitive)."
for secret in "$root_password" "$be_password" "$ai_password" "$moodle_password" "$redis_password" "$ai_redis_password"; do
  valid_secret "$secret" || fail "All DB/Redis passwords must be 24-128 URL-safe characters (openssl rand -hex 32)."
done
# Prevent accidental credential reuse between services, including Redis instances.
labels=(MARIADB_ROOT_PASSWORD BE_MARIADB_PASSWORD AI_MARIADB_PASSWORD MOODLE_DB_PASS REDIS_PASSWORD AI_REDIS_PASSWORD)
secrets=("$root_password" "$be_password" "$ai_password" "$moodle_password" "$redis_password" "$ai_redis_password")
for i in "${!labels[@]}"; do
  for ((j = 0; j < i; j++)); do
    [[ "${secrets[$i]}" != "${secrets[$j]}" ]] || \
      fail "${labels[$i]} must be a unique secret; do not reuse credentials across services."
  done
done

if [[ "$mode" == "check" ]]; then
  echo "✓ Development DB/Redis account names and distinct secrets passed preflight."
  exit 0
fi

compose=(docker compose -f docker-compose.yml)
run_sql() {
  # Root connects over the local Unix socket inside the DB container. Read the
  # container's already-injected secret there; do not place it in host argv.
  "${compose[@]}" exec -T mariadb sh -c \
    'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb --protocol=socket --user=root --batch --skip-column-names'
}

if [[ "$mode" == "bootstrap-dev" ]]; then
  run_sql <<SQL
CREATE USER IF NOT EXISTS '${be_user}'@'%' IDENTIFIED BY '${be_password}';
ALTER USER '${be_user}'@'%' IDENTIFIED BY '${be_password}';
GRANT ALL PRIVILEGES ON ${db}.* TO '${be_user}'@'%';
CREATE USER IF NOT EXISTS '${ai_user}'@'%' IDENTIFIED BY '${ai_password}';
ALTER USER '${ai_user}'@'%' IDENTIFIED BY '${ai_password}';
CREATE USER IF NOT EXISTS '${moodle_user}'@'%' IDENTIFIED BY '${moodle_password}';
ALTER USER '${moodle_user}'@'%' IDENTIFIED BY '${moodle_password}';
GRANT ALL PRIVILEGES ON ${moodle_db}.* TO '${moodle_user}'@'%';
FLUSH PRIVILEGES;
SQL
  echo "✓ Local development DB accounts provisioned. AI has no grant until grant-ai runs."
else
  run_sql <<SQL
CREATE USER IF NOT EXISTS '${ai_user}'@'%' IDENTIFIED BY '${ai_password}';
ALTER USER '${ai_user}'@'%' IDENTIFIED BY '${ai_password}';
REVOKE ALL PRIVILEGES, GRANT OPTION FROM '${ai_user}'@'%';
GRANT SELECT, INSERT ON ${db}.ntt_ai_tasks TO '${ai_user}'@'%';
GRANT SELECT ON ${db}.ntt_issue_types TO '${ai_user}'@'%';
GRANT UPDATE (status, claim_token, attempt_count, started_at, finished_at, error_code, error_message,
              result_json, raw_response, is_json_valid, model_name, model_digest,
              runtime_version, prompt_version, params_json, usage_json, inference_ms)
    ON ${db}.ntt_ai_tasks TO '${ai_user}'@'%';
GRANT SELECT, INSERT ON ${db}.ntt_ai_suggestions TO '${ai_user}'@'%';
FLUSH PRIVILEGES;
SQL
  echo "✓ AI worker table/column grants applied. Verify SHOW GRANTS and denied access before starting worker."
fi
