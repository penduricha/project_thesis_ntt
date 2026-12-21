#!/usr/bin/env bash
# =============================================================================
#  build-containers.sh — quản lý vòng đời container của đồ án
# =============================================================================
#  CÁCH DÙNG
#      chmod +x build-containers.sh
#
#      ./build-containers.sh up        # guarded local development bootstrap
#      ./build-containers.sh ps        # xem trạng thái
#      ./build-containers.sh logs      # xem log Spring Boot (be_web_admin)
#      ./build-containers.sh down      # dừng, GIỮ dữ liệu
#      ./build-containers.sh clean     # dừng và XOÁ local development data
#
#  CÁC LỆNH PHỤ (thêm vì sẽ cần khi demo)
#      ./build-containers.sh logs nginx      # log service khác
#      ./build-containers.sh logs moodle_php
#      ./build-containers.sh restart <svc>   # khởi động lại 1 service
#      ./build-containers.sh shell <svc>     # vào trong container
#      ./build-containers.sh check           # kiểm tra nhanh mọi cổng
#      ./build-containers.sh rebuild <svc>   # build lại 1 service (sửa code)
#
#  Development stack has 8 services: nginx (dev-http profile), mariadb,
#  backend Redis, AI Redis, be_web_admin, ai_worker, moodle_php and moodle_cron.
#  The two Redis instances intentionally have separate volumes and networks.
# =============================================================================

set -euo pipefail

# Luôn chạy từ thư mục chứa script, dù gọi từ đâu.
# Nhờ vậy `./build-containers.sh` chạy được kể cả khi đứng ở gốc repo.
cd "$(dirname "$0")"

RED=$'\e[31m'; GREEN=$'\e[32m'; YELLOW=$'\e[33m'
BLUE=$'\e[34m'; BOLD=$'\e[1m'; NC=$'\e[0m'

COMPOSE_FILE="docker-compose.yml"
# This helper is local development only. HTTP NGINX is deliberately opt-in by profile.
DC=(docker compose --profile dev-http -f "$COMPOSE_FILE" -f docker-compose.dev.yml)

ok()   { echo "${GREEN}✓${NC} $*"; }
warn() { echo "${YELLOW}!${NC} $*"; }
fail() { echo "${RED}✗${NC} $*" >&2; exit 1; }
info() { echo "${BLUE}→${NC} $*"; }

# =============================================================================
#  Kiểm tra tiên quyết
# =============================================================================
require_docker() {
    command -v docker >/dev/null 2>&1 \
        || fail "Chưa cài docker. Xem https://docs.docker.com/engine/install/"
    docker compose version >/dev/null 2>&1 \
        || fail "Không có 'docker compose' (plugin v2). Bản 'docker-compose' (v1, có gạch nối) KHÔNG dùng được với file này."
    docker info >/dev/null 2>&1 \
        || fail "Docker daemon chưa chạy. Bật Docker Desktop hoặc: sudo systemctl start docker"
}

# Đọc một biến từ .env mà không 'source' (giá trị có ký tự đặc biệt sẽ phá shell).
env_val() { grep -E "^$1=" .env | head -1 | cut -d= -f2- || true; }

# =============================================================================
#  up — build và chạy
# =============================================================================
cmd_up() {
    # Centralize local-only checks, DB account provisioning, schema bootstrap,
    # TLS profile selection and readiness waiting in the reviewed entrypoint.
    bash ./up.sh
    cmd_ps
    cmd_urls
}

# =============================================================================
#  ps — trạng thái
# =============================================================================
cmd_ps() {
    require_docker
    echo
    echo "${BOLD}Trạng thái container${NC}"
    "${DC[@]}" ps
    echo
    # Cảnh báo nếu có container thoát — 'ps' một mình không đủ nổi bật.
    local exited
    exited=$("${DC[@]}" ps -a --filter status=exited --format '{{.Name}}' 2>/dev/null || true)
    if [[ -n "$exited" ]]; then
        warn "Có container đã thoát:"
        echo "$exited" | sed 's/^/     /'
        echo "     Xem log:  ./build-containers.sh logs <tên_service>"
    fi
}

cmd_urls() {
    local qbank admin moodle
    qbank="$(env_val QBANK_HOST_PORT 2>/dev/null || true)"; qbank="${qbank:-5176}"
    admin="$(env_val ADMIN_HOST_PORT 2>/dev/null || true)"; admin="${admin:-8085}"
    moodle="$(env_val MOODLE_HOST_PORT 2>/dev/null || true)"; moodle="${moodle:-8001}"
    echo
    echo "${BOLD}Local development URLs (loopback HTTP only)${NC}"
    echo "   ${GREEN}http://qbank.local:${qbank}${NC}     QBank Console + API"
    echo "   ${GREEN}http://admin.local:${admin}${NC}     fe_web_admin + API"
    echo "   ${GREEN}http://moodle.local:${moodle}${NC}    Moodle"
    echo
    echo "   MariaDB/Redis are not published. Use the debug overlay only on a trusted host."
    echo "   Chưa thêm tên miền?  sudo bash hosts-setup.sh"
}

# =============================================================================
#  logs — mặc định be_web_admin (Spring Boot)
# =============================================================================
cmd_logs() {
    require_docker
    local svc="${1:-be_web_admin}"
    info "Log của ${BOLD}${svc}${NC} — Ctrl+C để thoát"
    echo
    "${DC[@]}" logs -f --tail=100 "$svc"
}

# =============================================================================
#  down — dừng, GIỮ dữ liệu
# =============================================================================
cmd_down() {
    require_docker
    info "Dừng container (dữ liệu CSDL và Redis được GIỮ lại)"
    "${DC[@]}" down
    ok "Đã dừng. Dữ liệu vẫn còn — chạy 'up' để tiếp tục với dữ liệu cũ."
}

# =============================================================================
#  clean — dừng và XOÁ dữ liệu
# =============================================================================
cmd_clean() {
    require_docker
    echo
    echo "${RED}${BOLD}THAO TÁC NÀY XOÁ VĨNH VIỄN:${NC}"
    echo "   - CSDL ntt_university, moodle_503, ntt_demo_llm và các Redis volume"
    echo "   - Toàn bộ dữ liệu Redis backend và AI worker"
    echo "   - Dữ liệu Moodle (moodledata: bài làm, file tải lên, cache)"
    echo
    echo "   Mã nguồn trong repo KHÔNG bị ảnh hưởng."
    echo
    read -r -p "Gõ chính xác 'xoa' để xác nhận: " answer
    echo
    if [[ "$answer" != "xoa" ]]; then
        warn "Đã huỷ. Không xoá gì."
        exit 0
    fi

    info "Dừng và xoá volume..."
    "${DC[@]}" down -v
    ok "Đã xoá sạch. Lần 'up' sau sẽ tạo CSDL mới từ đầu (chạy mysql-init)."
}

# =============================================================================
#  restart / shell / check / rebuild
# =============================================================================
cmd_restart() {
    require_docker
    local svc="${1:-}"
    [[ -n "$svc" ]] || fail "Cần tên service. Ví dụ: ./build-containers.sh restart nginx"
    info "Khởi động lại ${BOLD}${svc}${NC}"
    "${DC[@]}" restart "$svc"
    ok "Xong"
}

cmd_shell() {
    require_docker
    local svc="${1:-}"
    [[ -n "$svc" ]] || fail "Cần tên service. Ví dụ: ./build-containers.sh shell mariadb"
    # mariadb và redis không có bash, dùng sh; các image khác cũng có sh.
    info "Vào shell của ${BOLD}${svc}${NC} (gõ 'exit' để ra)"
    "${DC[@]}" exec "$svc" sh
}

cmd_check() {
    require_docker
    echo
    echo "${BOLD}Kiểm tra cổng${NC}"
    local qbank admin moodle
    qbank="$(env_val QBANK_HOST_PORT 2>/dev/null || true)"; qbank="${qbank:-5176}"
    admin="$(env_val ADMIN_HOST_PORT 2>/dev/null || true)"; admin="${admin:-8085}"
    moodle="$(env_val MOODLE_HOST_PORT 2>/dev/null || true)"; moodle="${moodle:-8001}"

    local code
    for entry in "qbank:$qbank" "admin:$admin" "moodle:$moodle"; do
        local name="${entry%%:*}" port="${entry##*:}"
        # -s: im lặng, -o /dev/null: bỏ nội dung, -w: chỉ in mã HTTP
        # --max-time 5: không treo nếu cổng bị chặn
        code=$(curl -s -o /dev/null --max-time 5 -w '%{http_code}' "http://localhost:${port}/" 2>/dev/null || echo "000")
        if [[ "$code" == "000" ]]; then
            printf '  %s %-8s :%-5s  %s\n' "${RED}✗${NC}" "$name" "$port" "không kết nối được"
        elif [[ "$code" =~ ^[23] ]]; then
            printf '  %s %-8s :%-5s  HTTP %s\n' "${GREEN}✓${NC}" "$name" "$port" "$code"
        else
            printf '  %s %-8s :%-5s  HTTP %s\n' "${YELLOW}!${NC}" "$name" "$port" "$code"
        fi
    done

    echo
    echo "${BOLD}Kiểm tra CSDL / Redis${NC}"
    local root_password redis_password ai_redis_password
    root_password="$(env_val MARIADB_ROOT_PASSWORD)"
    redis_password="$(env_val REDIS_PASSWORD)"
    ai_redis_password="$(env_val AI_REDIS_PASSWORD)"
    if "${DC[@]}" exec -T -e "MYSQL_PWD=${root_password}" mariadb mariadb --protocol=socket --user=root -e 'SHOW DATABASES;' >/dev/null 2>&1; then
        printf '  %s MariaDB  database list:\n' "${GREEN}✓${NC}"
        "${DC[@]}" exec -T -e "MYSQL_PWD=${root_password}" mariadb mariadb --protocol=socket --user=root -N -e 'SHOW DATABASES;' 2>/dev/null \
            | grep -vE '^(information_schema|performance_schema|mysql|sys)$' | sed 's/^/       /'
    else
        printf '  %s MariaDB  not reachable\n' "${RED}✗${NC}"
    fi

    if "${DC[@]}" exec -T -e "REDISCLI_AUTH=${redis_password}" redis redis-cli ping 2>/dev/null | grep -q PONG; then
        printf '  %s Backend Redis    PONG\n' "${GREEN}✓${NC}"
    else
        printf '  %s Backend Redis    not reachable\n' "${RED}✗${NC}"
    fi
    if "${DC[@]}" exec -T -e "REDISCLI_AUTH=${ai_redis_password}" ai_redis redis-cli ping 2>/dev/null | grep -q PONG; then
        printf '  %s AI Redis         PONG\n' "${GREEN}✓${NC}"
    else
        printf '  %s AI Redis         not reachable\n' "${RED}✗${NC}"
    fi
    echo
}

cmd_rebuild() {
    require_docker
    local svc="${1:-}"
    [[ -n "$svc" ]] || fail "Cần tên service. Ví dụ: ./build-containers.sh rebuild be_web_admin"
    info "Build lại ${BOLD}${svc}${NC} và khởi động lại"
    "${DC[@]}" up -d --build "$svc"
    ok "Xong"
}

# =============================================================================
#  Điều hướng
# =============================================================================
usage() {
    # Lấy phần đầu file (khối comment mô tả) và bỏ dấu "# " ở đầu mỗi dòng.
    # Dải 5..26 là phần thân khối comment mô tả ở đầu file.
    sed -n '5,26p' "$0" | sed -E 's/^# ?//'
}

case "${1:-}" in
    up)       cmd_up ;;
    ps|status) cmd_ps ;;
    logs)     cmd_logs "${2:-}" ;;
    down)     cmd_down ;;
    clean)    cmd_clean ;;
    restart)  cmd_restart "${2:-}" ;;
    shell|exec) cmd_shell "${2:-}" ;;
    check)    cmd_check ;;
    rebuild)  cmd_rebuild "${2:-}" ;;
    -h|--help|help) usage ;;
    "")
        usage
        exit 1
        ;;
    *)
        fail "Không hiểu lệnh '$1'. Chạy './build-containers.sh --help' để xem danh sách."
        ;;
esac
