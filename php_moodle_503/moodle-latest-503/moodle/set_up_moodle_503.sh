#!/bin/bash

# ==============================================================================
# Script cài đặt Moodle tự động dùng PHP 8.4
# Tên cơ sở dữ liệu: moodle_503 (utf8mb4_unicode_ci)
# ==============================================================================

# Mật khẩu KHÔNG nằm trong file này. Đặt trước khi chạy, hoặc để script hỏi:
#   export MOODLE_DB_PASS='...'      # mật khẩu MariaDB của user cài đặt
#   export MOODLE_ADMIN_PASS='...'   # mật khẩu tài khoản admin của Moodle (phải đạt chính sách mật khẩu của Moodle)
# Các giá trị khác có thể đổi bằng biến môi trường (có mặc định): MOODLE_DB_USER, MOODLE_DB_HOST, MOODLE_DB_PORT,
# MOODLE_DB_NAME, MOODLE_WWWROOT, MOODLE_DATAROOT, MOODLE_ADMIN_USER, MOODLE_ADMIN_EMAIL.

set -e

PHP_VER="8.4"

DB_USER="${MOODLE_DB_USER:-root}"
DB_HOST="${MOODLE_DB_HOST:-127.0.0.1}"
DB_PORT="${MOODLE_DB_PORT:-3306}"
DB_NAME="${MOODLE_DB_NAME:-moodle_503}"
WWWROOT="${MOODLE_WWWROOT:-http://localhost:8000}"
DATAROOT="${MOODLE_DATAROOT:-/var/www/moodledata}"
ADMIN_USER="${MOODLE_ADMIN_USER:-admin}"
ADMIN_EMAIL="${MOODLE_ADMIN_EMAIL:-admin@example.com}"

# Lấy mật khẩu từ biến môi trường; nếu thiếu thì hỏi (không hiện ký tự gõ). Không có terminal thì dừng, không đoán.
require_secret() {
    local var="$1" label="$2"
    if [ -z "${!var:-}" ]; then
        if [ -t 0 ]; then
            read -rsp "$label: " "$var"
            echo
        fi
        if [ -z "${!var:-}" ]; then
            echo "Thiếu $var. Đặt biến môi trường $var rồi chạy lại." >&2
            exit 1
        fi
    fi
}
require_secret MOODLE_DB_PASS "Mật khẩu MariaDB của user '$DB_USER'"
require_secret MOODLE_ADMIN_PASS "Mật khẩu tài khoản admin Moodle mới"

echo "[1/4] Kiểm tra và thiết lập phiên bản PHP $PHP_VER làm mặc định..."
sudo update-alternatives --set php /usr/bin/php${PHP_VER} || true
php -v

echo "[2/4] Cấu hình max_input_vars = 10000 trong php.ini (PHP $PHP_VER)..."
CLI_INI="/etc/php/$PHP_VER/cli/php.ini"

if [ -f "$CLI_INI" ]; then
    if grep -q "^max_input_vars" "$CLI_INI"; then
        sudo sed -i 's/^max_input_vars =.*/max_input_vars = 10000/' "$CLI_INI"
    elif grep -q "^;max_input_vars" "$CLI_INI"; then
        sudo sed -i 's/^;max_input_vars =.*/max_input_vars = 10000/' "$CLI_INI"
    else
        echo "max_input_vars = 10000" | sudo tee -a "$CLI_INI" > /dev/null
    fi
    echo " -> Đã cập nhật thành công max_input_vars = 10000 tại $CLI_INI"
fi

echo "[3/4] Khởi tạo Cơ sở dữ liệu MariaDB 'moodle_503' (utf8mb4_unicode_ci) và thư mục moodledata..."
sudo systemctl enable mariadb || sudo systemctl enable mysql
sudo systemctl start mariadb || sudo systemctl start mysql

# Mật khẩu đi qua biến môi trường MYSQL_PWD của client (không nằm trong danh sách tiến trình như tham số -p).
CREATE_DB_SQL="CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
MYSQL_PWD="$MOODLE_DB_PASS" mariadb -u "$DB_USER" -h "$DB_HOST" -P "$DB_PORT" -e "$CREATE_DB_SQL" || \
MYSQL_PWD="$MOODLE_DB_PASS" mysql -u "$DB_USER" -h "$DB_HOST" -P "$DB_PORT" -e "$CREATE_DB_SQL"

sudo mkdir -p "$DATAROOT"
sudo chown -R www-data:www-data "$DATAROOT"
sudo chmod -R 777 "$DATAROOT"

echo "[4/4] Tiến hành cài đặt Moodle và tạo config.php tự động qua CLI..."
rm -f config.php

# Lưu ý: install.php chỉ nhận mật khẩu qua tham số dòng lệnh nên nó hiện trong danh sách tiến trình của máy này
# trong lúc cài. Chỉ chạy script này trên máy phát triển của riêng bạn.
php admin/cli/install.php \
  --agree-license \
  --lang="en" \
  --wwwroot="$WWWROOT" \
  --dataroot="$DATAROOT" \
  --dbtype="mariadb" \
  --dbhost="$DB_HOST" \
  --dbname="$DB_NAME" \
  --dbuser="$DB_USER" \
  --dbpass="$MOODLE_DB_PASS" \
  --dbport="$DB_PORT" \
  --adminuser="$ADMIN_USER" \
  --adminpass="$MOODLE_ADMIN_PASS" \
  --adminemail="$ADMIN_EMAIL" \
  --fullname="Hệ Thống Học Trực Tuyến Moodle 503" \
  --shortname="Moodle503" \
  --non-interactive

# install.php vừa sinh ra config.php mới chứa mật khẩu DB dạng chữ thường. Trong repo, config.php được git theo dõi và
# đọc mật khẩu từ config.local.php (không commit) hoặc biến môi trường, nên: ghi mật khẩu vào config.local.php rồi
# khôi phục config.php của repo, để mật khẩu không bị commit nhầm.
if git ls-files --error-unmatch config.php >/dev/null 2>&1; then
    if [ ! -e config.local.php ]; then
        (
            umask 077
            MOODLE_REDIS_PASS="${MOODLE_REDIS_PASS:-}" php -r 'echo "<?php\nreturn ", var_export(["dbpass" => getenv("MOODLE_DB_PASS"), "redis_pass" => (string) getenv("MOODLE_REDIS_PASS")], true), ";\n";' > config.local.php
        )
        echo " -> Đã ghi mật khẩu vào config.local.php (không commit)."
    else
        echo " -> config.local.php đã có, giữ nguyên: bảo đảm 'dbpass' trong đó khớp với MOODLE_DB_PASS."
    fi
    git checkout -- config.php
fi

php admin/cli/cron.php

php admin/cli/purge_caches.php

echo "=================================================================="
echo " HOÀN TẤT CÀI ĐẶT MOODLE VỚI PHP 8.4 THÀNH CÔNG!"
echo " Bạn có thể khởi động server bằng lệnh:"
echo " php -S localhost:8000 -t public"
echo "=================================================================="