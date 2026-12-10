-- ============================================================================================
-- V1 - BASELINE 7 BẢNG XÁC THỰC (ntt_courses, ntt_admins, ntt_mobile_devices,
--      ntt_web_sessions, ntt_totp_credentials, ntt_backup_codes, ntt_auth_audit_logs)
--
-- TẠI SAO PHẢI VIẾT MỚI: 7 bảng này CHƯA TỪNG có CREATE TABLE trong repo. Chúng tồn tại vì
--   `spring.jpa.hibernate.ddl-auto = update` tự sinh ra từ entity khi chạy lần đầu; file
--   2026-11-19-01-auth-drift-fix.sql chỉ SỬA (ALTER) chúng. Vì vậy "dựng database từ số 0"
--   là bất khả thi cho tới khi có file này.
--
-- NGUỒN THIẾT KẾ (theo thứ tự ưu tiên):
--   1. model/jpa/{Course,Admin,MobileDevice,WebSession,TotpCredential,BackupCode,AuthAuditLog}.java
--      -> cột, kiểu, chiều dài, NOT NULL, tên FK (mô phỏng đúng DDL mà ddl-auto=update sẽ sinh).
--   2. sql/2026-11-19-01-auth-drift-fix.sql -> state SAU khi chạy drift-fix (đã gộp vào đây,
--      không còn là migration riêng: enum CHỮ HOA, ix_admin_role_status, ix_audit_*...).
--      Hệ quả: V1 dựng schema = trạng thái prod sau file 01. Chạy lại trên DB đã có bảng là
--      no-op nhờ IF NOT EXISTS.
--   3. sql/2026-11-14-totp-disable-events.sql (V9) vẫn nằm cuối chuỗi: event_type -> VARCHAR(30).
--
-- RỦI RO PHẢI BIẾT: đây là baseline DO SUY DIỄN từ entity, không phải trích từ prod.
--   Trước khi tin một database dựng mới, đối chiếu prod:
--     mysqldump --no-data --skip-comments <db> | grep -A40 'CREATE TABLE `ntt_admins`'
--   Nếu prod lệch (thiếu/vượt cột), sửa V1 hoặc thêm V1x__align_auth_tables.sql, KHÔNG im lặng.
--
-- QUY ƯỚC: utf8mb4 + InnoDB, datetime(6) lưu UTC, enum VIẾT HOA (@Enumerated(EnumType.STRING)).
-- ============================================================================================

SET NAMES utf8mb4;

-- --------------------------------------------------------------------------------------------
-- 1. ntt_courses — application tự cấp course_id (KHÔNG AUTO_INCREMENT, xem drift-fix 1.7)
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_courses
(
    course_id        BIGINT       NOT NULL,
    training_system  VARCHAR(100) NOT NULL COMMENT 'nvarchar(100) theo entity Course',
    branch           VARCHAR(100) NOT NULL,
    industry         VARCHAR(100) NOT NULL,
    faculty          VARCHAR(50)  NOT NULL,
    major            VARCHAR(100) NOT NULL,
    type_of_training VARCHAR(50)  NOT NULL,
    year_opening     INT          NOT NULL,
    PRIMARY KEY (course_id),
    KEY ix_course_faculty_major (faculty, major)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 2. ntt_admins — tài khoản quản trị (web + mobile + AI node)
--    account_status DEFAULT 'PENDING' đúng như trạng thái sau drift-fix; V11 đổi DEFAULT
--    thành 'ACTIVE' và backfill — đó là migration BẮT BUỘC trước khi bật login allow-list.
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_admins
(
    admin_id            BIGINT      NOT NULL,
    password            VARCHAR(100) NULL COMMENT 'BCrypt hash',
    admin_name          VARCHAR(100) NULL,
    address             VARCHAR(255) NULL,
    id_card             VARCHAR(12)  NULL COMMENT 'Mã định danh, duy nhất',
    role                ENUM ('ADMIN', 'LECTURER') NOT NULL DEFAULT 'ADMIN',
    gender              BIT(1)       NULL,
    date_of_birth_admin DATE         NULL,
    totp_enabled        BIT(1)       NULL DEFAULT b'0',
    account_status      ENUM ('PENDING', 'ACTIVE', 'LOCKED', 'DISABLED') NOT NULL DEFAULT 'PENDING',
    password_changed_at DATETIME(6)  NULL,
    last_login_at       DATETIME(6)  NULL,
    created_at          DATETIME(6)  NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at          DATETIME(6)  NULL DEFAULT CURRENT_TIMESTAMP(6),
    course_id           BIGINT       NULL,
    PRIMARY KEY (admin_id),
    UNIQUE KEY uq_admin_id_card (id_card),
    KEY ix_admin_role_status (role, account_status),
    CONSTRAINT fk_course_admin FOREIGN KEY (course_id) REFERENCES ntt_courses (course_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 3. ntt_mobile_devices — thiết bị đã ghép với admin (public_key là fingerprint, không phải
--    bí mật; FL-05 đã bỏ hẳn đường "public key tự ký" khỏi login flow)
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_mobile_devices
(
    device_id     BIGINT       NOT NULL AUTO_INCREMENT,
    admin_id      BIGINT       NULL,
    device_uuid   VARCHAR(64)  NULL,
    device_name   VARCHAR(100) NULL,
    platform      ENUM ('ANDROID', 'IOS') NULL,
    os_version    VARCHAR(50)  NULL,
    app_version   VARCHAR(20)  NULL,
    public_key    VARCHAR(512) NULL,
    status        ENUM ('PENDING', 'ACTIVE', 'REVOKED') NOT NULL DEFAULT 'PENDING',
    last_ip       VARCHAR(45)  NULL,
    last_seen_at  DATETIME(6)  NULL,
    registered_at DATETIME(6)  NULL DEFAULT CURRENT_TIMESTAMP(6),
    revoked_at    DATETIME(6)  NULL,
    revoke_reason VARCHAR(100) NULL,
    PRIMARY KEY (device_id),
    UNIQUE KEY uq_device_uuid (device_uuid),
    UNIQUE KEY uq_device_public_key (public_key),
    KEY ix_device_admin_status (admin_id, status),
    CONSTRAINT fk_admin_mobile_device FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 4. ntt_web_sessions — phiên web (refresh token chỉ lưu HASH, xem BE-02/TokenDigest)
--    session_id do ứng dụng cấp (UUID) nên không AUTO_INCREMENT.
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_web_sessions
(
    session_id          CHAR(36)    NOT NULL,
    admin_id            BIGINT      NULL,
    device_id           BIGINT      NULL,
    refresh_token_hash  CHAR(64)    NULL,
    ip_address          VARCHAR(45) NULL,
    user_agent          VARCHAR(255) NULL,
    status              ENUM ('ACTIVE', 'LOGGED_OUT', 'EXPIRED', 'REVOKED') NOT NULL DEFAULT 'ACTIVE',
    created_at          DATETIME(6) NULL DEFAULT CURRENT_TIMESTAMP(6),
    expires_at          DATETIME(6) NULL,
    revoked_at          DATETIME(6) NULL,
    revoke_reason       VARCHAR(100) NULL,
    PRIMARY KEY (session_id),
    UNIQUE KEY uq_session_refresh_hash (refresh_token_hash),
    KEY ix_session_admin_status (admin_id, status, expires_at),
    CONSTRAINT fk_admin_web_session FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id),
    CONSTRAINT fk_device_web_session FOREIGN KEY (device_id) REFERENCES ntt_mobile_devices (device_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 5. ntt_totp_credentials — khóa TOTP đã mã hóa AES-GCM (TOTP_MASTER_KEY_V2, xem BE-14/BE-16)
--    Mỗi admin có thể có nhiều bản ghi theo lịch sử; device_id UNIQUE = 1 thiết bị 1 khóa.
--    iv UNIQUE giữ nguyên theo drift-fix (câu DROP INDEX trong 01 bị chú thích, chưa áp dụng).
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_totp_credentials
(
    credential_id  BIGINT        NOT NULL AUTO_INCREMENT,
    admin_id       BIGINT        NULL,
    device_id      BIGINT        NULL,
    secret_cipher  VARBINARY(64) NULL COMMENT 'AES-GCM ciphertext của secret Base32',
    iv             VARBINARY(12) NULL,
    kdf_salt       VARBINARY(16) NULL,
    key_version    INT           NULL DEFAULT 1,
    algorithm      VARCHAR(20)   NULL DEFAULT 'HmacSHA256',
    digits         TINYINT       NULL DEFAULT 6,
    period_seconds SMALLINT      NULL DEFAULT 30,
    confirmed      BIT(1)        NULL DEFAULT b'0',
    created_at     DATETIME(6)   NULL DEFAULT CURRENT_TIMESTAMP(6),
    confirmed_at   DATETIME(6)   NULL,
    PRIMARY KEY (credential_id),
    UNIQUE KEY uq_totp_device (device_id),
    UNIQUE KEY uq_totp_iv (iv),
    KEY ix_totp_admin_confirmed (admin_id, confirmed, confirmed_at),
    CONSTRAINT fk_admin_totp_credential FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id),
    CONSTRAINT fk_device_totp_credential FOREIGN KEY (device_id) REFERENCES ntt_mobile_devices (device_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 6. ntt_backup_codes — mã dự phòng (hash, không bao giờ lưu mã gốc)
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_backup_codes
(
    code_id    BIGINT      NOT NULL AUTO_INCREMENT,
    admin_id   BIGINT      NULL,
    code_hash  CHAR(60)    NULL COMMENT 'BCrypt hash của mã dự phòng',
    used       BIT(1)      NULL DEFAULT b'0',
    used_at    DATETIME(6) NULL,
    created_at DATETIME(6) NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (code_id),
    KEY ix_backup_admin_used (admin_id, used),
    CONSTRAINT fk_admin_backup_code FOREIGN KEY (admin_id) REFERENCES ntt_admins (admin_id)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- --------------------------------------------------------------------------------------------
-- 7. ntt_auth_audit_logs — nhật ký xác thực
--    event_type khởi tạo là VARCHAR(30) ngay từ đây theo @Column(length=30): dùng ENUM cho
--    cột sự kiện là cái bẫy (thêm giá trị mới phải ALTER, xem 2026-11-14-totp-disable-events).
--    V9 chỉ lặp lại để DB dựng từ bản cũ cũng về đúng trạng thái.
-- --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ntt_auth_audit_logs
(
    log_id     BIGINT       NOT NULL AUTO_INCREMENT,
    admin_id   BIGINT       NULL,
    device_id  BIGINT       NULL,
    event_type VARCHAR(30)  NULL COMMENT 'Tên hằng AuthEvent, KHÔNG dùng ENUM',
    success    BIT(1)       NULL,
    ip_address VARCHAR(45)  NULL,
    user_agent VARCHAR(255) NULL,
    detail     VARCHAR(255) NULL,
    created_at DATETIME(6)  NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (log_id),
    KEY ix_audit_admin_time (admin_id, created_at),
    KEY ix_audit_event_time (event_type, created_at)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_unicode_ci;

-- ============================================================================================
-- PHẦN TỰ VÁ (nguyên văn nội dung sql/2026-11-19-01-auth-drift-fix.sql, đã gộp vào baseline)
--
-- Trên database dựng MỚI thì mọi câu dưới đây là no-op (V1 đã tạo đúng state sau drift-fix).
-- Trên database ĐÃ TỒN TẠI mà chưa từng chạy file 01 — hoặc chạy thiếu — chúng đưa schema về
-- đúng state mà ứng dụng yêu cầu. Đây là lý do baseline không chỉ là "CREATE TABLE".
-- event_type KHÔNG nằm ở đây: V9__auth_event_varchar.sql lo (giữ nguyên thứ tự lịch sử).
-- ============================================================================================
ALTER TABLE ntt_admins
    ADD COLUMN IF NOT EXISTS role ENUM ('ADMIN', 'LECTURER') NOT NULL DEFAULT 'ADMIN';

ALTER TABLE ntt_admins
    MODIFY COLUMN account_status ENUM ('PENDING', 'ACTIVE', 'LOCKED', 'DISABLED') NOT NULL DEFAULT 'PENDING';

ALTER TABLE ntt_admins
    ADD INDEX IF NOT EXISTS ix_admin_role_status (role, account_status);
ALTER TABLE ntt_auth_audit_logs
    ADD INDEX IF NOT EXISTS ix_audit_admin_time (admin_id, created_at);
ALTER TABLE ntt_auth_audit_logs
    ADD INDEX IF NOT EXISTS ix_audit_event_time (event_type, created_at);
ALTER TABLE ntt_totp_credentials
    ADD INDEX IF NOT EXISTS ix_totp_admin_confirmed (admin_id, confirmed, confirmed_at);
ALTER TABLE ntt_backup_codes
    ADD INDEX IF NOT EXISTS ix_backup_admin_used (admin_id, used);
ALTER TABLE ntt_mobile_devices
    ADD INDEX IF NOT EXISTS ix_device_admin_status (admin_id, status);
ALTER TABLE ntt_web_sessions
    ADD INDEX IF NOT EXISTS ix_session_admin_status (admin_id, status, expires_at);
ALTER TABLE ntt_courses
    ADD INDEX IF NOT EXISTS ix_course_faculty_major (faculty, major);

-- --------------------------------------------------------------------------------------------
-- KIỂM TRA SAU KHI CHẠY
-- --------------------------------------------------------------------------------------------
-- SHOW COLUMNS FROM ntt_admins LIKE 'role';           -> enum('ADMIN','LECTURER')
-- SHOW COLUMNS FROM ntt_auth_audit_logs LIKE 'event_type'; -> varchar(30)
-- SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()
--   AND TABLE_NAME LIKE 'ntt_%';                      -> đủ 7 bảng
