-- =============================================================================
--  Tạo CSDL cho từng thành phần
-- =============================================================================
--  File này chạy TỰ ĐỘNG DUY NHẤT MỘT LẦN, khi volume mariadb_data còn trống
--  (lần đầu `docker compose up`). Chạy lại trên volume đã có dữ liệu thì
--  MariaDB BỎ QUA hoàn toàn — đây là hành vi của image chính thức, không phải
--  do file này. Nhờ vậy dữ liệu thật không bao giờ bị ghi đè.
--
--  Muốn chạy lại từ đầu:  docker compose down -v   (XOÁ TOÀN BỘ DỮ LIỆU)
--
--  This file creates databases only. Root is local-only on newly initialized
--  volumes; application accounts are provisioned separately with scoped grants.
--  Never use the MariaDB root account in a Spring or Moodle container.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) ntt_university — CSDL chính của be-web-admin (Spring điều phối)
-- -----------------------------------------------------------------------------
-- This initializes only the database and charset. Apply the versioned SQL migrations
-- before startup; Hibernate defaults to validate (local dev overlay opts into update).
-- utf8mb4: cần cho tiếng Việt có dấu.
-- utf8mb4_unicode_ci: so sánh/sắp xếp đúng thứ tự chữ Việt
-- (khác utf8mb4_general_ci ở chỗ phân biệt a/ă/â đúng).
CREATE DATABASE IF NOT EXISTS `ntt_university`
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2) moodle_503 — CSDL của Moodle
-- -----------------------------------------------------------------------------
-- Tên này PHẢI khớp với:
--   - $CFG->dbname trong php_moodle_503/.../config.php
--   - MOODLE_DB_NAME trong deploy/.env
-- Moodle tự tạo ~400 bảng trong quá trình cài đặt.
-- Charset BẮT BUỘC utf8mb4: nếu không, tên khoá học và bài làm tiếng Việt
-- sẽ bị lỗi hiển thị hoặc mất dấu ngay từ bước cài.
CREATE DATABASE IF NOT EXISTS `moodle_503`
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3) ntt_demo_llm — sandbox tùy chọn cho project server-ai-worker độc lập
-- -----------------------------------------------------------------------------
-- Không dùng bởi worker tích hợp be-server-ai (worker đó dùng ntt_university).
-- Tạo database rỗng để chạy demo nếu muốn; tạo account riêng và chỉ cấp quyền
-- trên schema này theo server-ai-worker/HUONG-DAN.md. Không dùng MariaDB root.
CREATE DATABASE IF NOT EXISTS `ntt_demo_llm`
    DEFAULT CHARACTER SET utf8mb4
    DEFAULT COLLATE utf8mb4_unicode_ci;
