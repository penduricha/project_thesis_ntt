#!/usr/bin/env bash
# Start the local development stack safely and provision scoped DB accounts.
set -euo pipefail
cd "$(dirname "$0")"

RED=$'\e[31m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'; NC=$'\e[0m'
fail() { echo "${RED}✗ $*${NC}" >&2; exit 1; }
ok()   { echo "${GREEN}✓ $*${NC}"; }
warn() { echo "${YELLOW}! $*${NC}"; }

[[ -f .env ]] || fail "Missing deploy/.env. Copy deploy/.env.example and fill all required secrets."
mode="${DEPLOYMENT_MODE:-$(grep -E '^DEPLOYMENT_MODE=' .env | head -n 1 | cut -d= -f2- || true)}"
mode="${mode:-development}"
[[ "$mode" == "development" ]] || fail "deploy/up.sh only starts the loopback HTTP development stack; production requires a separately reviewed TLS edge."

required=(MARIADB_ROOT_PASSWORD BE_MARIADB_USERNAME BE_MARIADB_PASSWORD AI_MARIADB_USERNAME AI_MARIADB_PASSWORD MOODLE_DB_USER MOODLE_DB_PASS REDIS_PASSWORD AI_REDIS_PASSWORD JWT_SECRET TOTP_MASTER_KEY_V2 AI_INTERNAL_TOKEN)
missing=()
for key in "${required[@]}"; do
  value="$(grep -E "^${key}=" .env | head -n 1 | cut -d= -f2- || true)"
  [[ -n "${value// }" ]] || missing+=("$key")
done
if [[ "$(grep -E '^APP_SEED_ENABLED=' .env | head -n 1 | cut -d= -f2- || true)" == "true" ]] && \
   [[ -z "$(grep -E '^APP_SEED_DEFAULT_PASSWORD=' .env | head -n 1 | cut -d= -f2- || true)" ]]; then
  missing+=(APP_SEED_DEFAULT_PASSWORD)
fi
if ((${#missing[@]})); then
  printf '\n%sRequired .env values are empty:%s\n' "$RED" "$NC" >&2
  printf '  - %s\n' "${missing[@]}" >&2
  fail "Use distinct random secrets; DB/Redis passwords must be 24-128 URL-safe characters (openssl rand -hex 32)."
fi
# Validate distinct service identities/secrets and reject root/reused DB accounts before
# Docker starts any service or the provisioning script interpolates values into SQL.
bash ./provision-db-users.sh check
for key in REDIS_PASSWORD AI_REDIS_PASSWORD; do
  value="$(grep -E "^${key}=" .env | head -n 1 | cut -d= -f2- || true)"
  [[ "$value" =~ ^[A-Za-z0-9_-]{24,128}$ ]] || fail "$key must be a unique 24-128 character URL-safe secret (openssl rand -hex 32)."
done

command -v docker >/dev/null 2>&1 || fail "Docker is not installed."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required."
docker compose up --help | grep -q -- '--wait' || fail "Docker Compose with 'up --wait' (v2.20+) is required."

compose=(docker compose --profile dev-http -f docker-compose.yml -f docker-compose.dev.yml)
"${compose[@]}" config --quiet

warn "This helper is local development only: it grants scoped DDL to the backend account and keeps HTTP ports on loopback. Do not use its DB grants for production."
warn "Set MOODLE_WWWROOT to the exact local browser URL."

echo "Starting internal databases..."
"${compose[@]}" up -d --wait mariadb redis ai_redis

echo "Provisioning local service accounts..."
bash ./provision-db-users.sh bootstrap-dev

echo "Building backend and waiting for schema creation..."
"${compose[@]}" up -d --build --wait be_web_admin

echo "Applying the AI worker table/column allow-list..."
bash ./provision-db-users.sh grant-ai

echo "Building and starting the full local stack..."
"${compose[@]}" up -d --build --wait

ok "Development stack is running."
echo "  QBank:  http://qbank.local:${QBANK_HOST_PORT:-5176}"
echo "  Admin:  http://admin.local:${ADMIN_HOST_PORT:-8085}"
echo "  Moodle: http://moodle.local:${MOODLE_HOST_PORT:-8001}"
echo "  Status: docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.dev.yml ps"
echo "  MariaDB/Redis ports are not published. For local debugging only, use docker-compose.debug.yml."
echo "  Configure hosts with: sudo bash deploy/hosts-setup.sh"
