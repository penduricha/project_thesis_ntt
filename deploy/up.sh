#!/usr/bin/env bash
# =============================================================================
#  Khởi động toàn bộ hệ thống bằng một lệnh
# =============================================================================
#      bash deploy/up.sh
#
#  Script này làm 3 việc mà nếu quên sẽ gây lỗi khó hiểu:
#   1. Kiểm tra có deploy/.env chưa (thiếu là Compose dừng ngay).
#   2. Kiểm tra biến BẮT BUỘC đã điền chưa (rỗng thì báo rõ biến nào).
#   3. Nhắc kiểm tra URL Moodle được cấu hình cho Compose.
# =============================================================================

set -euo pipefail

cd "$(dirname "$0")"

RED=$'\e[31m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'; NC=$'\e[0m'
fail() { echo "${RED}✗ $*${NC}" >&2; exit 1; }
ok()   { echo "${GREEN}✓ $*${NC}"; }
warn() { echo "${YELLOW}! $*${NC}"; }

# -----------------------------------------------------------------------------
# 1) File .env
# -----------------------------------------------------------------------------
if [[ ! -f .env ]]; then
    fail "Chưa có deploy/.env. Chạy:  cp deploy/.env.example deploy/.env  rồi điền các giá trị trống."
fi
ok "Đã có deploy/.env"

# -----------------------------------------------------------------------------
# 2) Biến bắt buộc
# -----------------------------------------------------------------------------
# Đọc file trực tiếp thay vì "source" để không làm hỏng shell hiện tại
# (giá trị có dấu cách hoặc ký tự đặc biệt sẽ phá script nếu source).
missing=()
# MARIADB_ROOT_PASSWORD đã bỏ: cấu hình mới chỉ dùng MARIADB_PASSWORD cho
# user root (xem ghi chú trong docker-compose.yml).
for k in MARIADB_PASSWORD REDIS_PASSWORD JWT_SECRET TOTP_MASTER_KEY_V2 AI_INTERNAL_TOKEN; do
    v="$(grep -E "^${k}=" .env | head -1 | cut -d= -f2- || true)"
    [[ -z "${v// }" ]] && missing+=("$k")
done

if [[ "$(grep -E '^APP_SEED_ENABLED=' .env | head -1 | cut -d= -f2- || true)" == "true" ]] && [[ -z "$(grep -E '^APP_SEED_DEFAULT_PASSWORD=' .env | head -1 | cut -d= -f2- || true)" ]]; then
    missing+=(APP_SEED_DEFAULT_PASSWORD)
fi

if [[ ${#missing[@]} -gt 0 ]]; then
    echo
    echo "${RED}Các biến sau đang để trống nhưng bắt buộc phải có:${NC}"
    for k in "${missing[@]}"; do
        case "$k" in
            JWT_SECRET)              hint="openssl rand -base64 48" ;;
            TOTP_MASTER_KEY_V2|AI_INTERNAL_TOKEN) hint="openssl rand -base64 32" ;;
            *)                       hint="openssl rand -base64 24" ;;
        esac
        echo "   - $k   (gợi ý: $hint)"
    done
    echo
    exit 1
fi
ok "Đã điền đủ biến bắt buộc"

# Moodle Compose uses deploy/moodle/config.docker.php, not the host's config.php.
# The operator must set MOODLE_WWWROOT to the exact URL used by the browser.
warn "Compose dùng config Moodle riêng từ deploy/.env; kiểm tra MOODLE_WWWROOT khớp URL truy cập."

# -----------------------------------------------------------------------------
# 4) Khởi động
# -----------------------------------------------------------------------------
echo
echo "Đang build và khởi động các container (lần đầu có thể mất 5-10 phút)..."
echo

docker compose -f docker-compose.yml up -d --build

echo
ok "Đã khởi động. Kiểm tra trạng thái:"
echo
echo "    docker compose -f deploy/docker-compose.yml ps"
echo
echo "Truy cập (CỔNG BẮT BUỘC có trong URL):"
echo "    http://qbank.local:5176    — QBank Console (Vue 3) + API"
echo "    http://admin.local:8085    — fe_web_admin (Vue cũ) + API"
echo "    http://moodle.local:8001   — Moodle"
echo
echo "Kiểm tra nhanh từng cổng:"
echo "    curl -I http://localhost:5176"
echo "    curl -I http://localhost:8085"
echo "    curl -I http://localhost:8001"
echo
echo "Kiểm tra CSDL / Redis (cổng publish ra host):"
echo "    MariaDB : 127.0.0.1:3308  user=root  pass=<MARIADB_PASSWORD>"
echo "    Redis   : 127.0.0.1:6381  pass=<REDIS_PASSWORD>  (DB1=spring, DB2=ai)"
echo
echo "    docker compose exec mariadb mariadb -uroot -p -e 'SHOW DATABASES;'"
echo "    docker compose exec redis redis-cli -a \"\$REDIS_PASSWORD\" info keyspace"
echo
echo "Chưa thêm tên miền vào /etc/hosts?  sudo bash deploy/hosts-setup.sh"
