package com.example.be_web_qbank.db;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Bằng chứng duy nhất rằng "schema authority" đã thật sự nằm trong SQL có version:
 * dựng một database RỖNG bằng đúng src/main/resources/db/migration, rồi kiểm schema đó
 * khớp những gì entity + nghiệp vụ cần.
 *
 * <p>Chạy có điều kiện ({@code RUN_DB_INTEGRATION=true}) trên MariaDB dùng một lần — cùng
 * kiểu gating mà AuthSessionRedisIntegrationTest dùng với Redis. CI job {@code db-migration}
 * khởi động {@code mariadb:11.4} (bản giống deploy/docker-compose.yml) rồi gọi test này.
 *
 * <p>Test gọi {@code Flyway.clean()} — thao tác XÓA TOÀN BỘ object trong schema. Vì vậy
 * {@link #assertDisposable()} chặn trước: host phải là vòng lặp cục bộ và tên database phải
 * mang dấu hiệu "chỉ để test". Không có ngoại lệ nào cho database thật.
 *
 * <p>Giới hạn thành thật: test KHÔNG boot Spring context, nên nó chứng minh migration dựng
 * được schema đúng theo SQL + entity metadata, chứ không chứng minh {@code ddl-auto=validate}
 * của Hibernate 6 chấp nhận schema đó (muốn vậy phải chạy app với FLYWAY_ENABLED=true trên
 * bản dump staging — xem sql/README.md). Nó cũng không chứng minh migration chạy bằng tài
 * khoản hạn chế quyền của sql/ops/grants.sql — tài khoản đó không có DDL, có chủ đích.
 */
@EnabledIfEnvironmentVariable(named = "RUN_DB_INTEGRATION", matches = "true")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SchemaMigrationFromEmptyTest {

    /** Bảng do entity JPA ánh xạ — thiếu một bảng là khởi động fail ở bước validate. */
    private static final List<String> ENTITY_TABLES = List.of(
            "ntt_courses", "ntt_admins", "ntt_mobile_devices", "ntt_web_sessions",
            "ntt_totp_credentials", "ntt_backup_codes", "ntt_auth_audit_logs",
            "ntt_subjects", "ntt_topics", "ntt_issue_types", "ntt_questions",
            "ntt_question_revisions", "ntt_ai_tasks", "ntt_ai_suggestions",
            "ntt_moodle_profiles", "ntt_moodle_exchanges", "ntt_moodle_exchange_items",
            "ntt_eval_runs", "ntt_eval_items", "ntt_eval_labels", "ntt_eval_predictions",
            "ntt_chat_conversations", "ntt_chat_members", "ntt_chat_messages",
            "ntt_totp_enrollment_fences");

    /** Bảng có trong DDL nhưng chưa/hông có entity (bảng trung gian ops, lưu trữ mã dự phòng). */
    private static final List<String> TABLES_WITHOUT_ENTITY = List.of(
            "ntt_subject_lecturers", "ntt_totp_confirm_receipts",
            "ntt_totp_recovery_sets", "ntt_totp_recovery_codes");

    /** Số migration trong chuỗi V1..V13 — đổi khi thêm file mới, có chủ đích. */
    private static final int EXPECTED_MIGRATIONS = 13;

    private static String jdbcUrl;
    private static String username;
    private static String password;

    @BeforeAll
    static void setup() throws Exception {
        jdbcUrl = System.getenv().getOrDefault(
                "TEST_MARIADB_URL", "jdbc:mariadb://127.0.0.1:3306/ntt_ci_test");
        username = System.getenv().getOrDefault("TEST_MARIADB_USERNAME", "root");
        password = System.getenv().getOrDefault("TEST_MARIADB_PASSWORD", "ci_only_password");
        assertDisposable(jdbcUrl);
        Class.forName("org.mariadb.jdbc.Driver");
    }

    static void assertDisposable(String url) {
        String hostPort = url.substring(url.indexOf("//") + 2);
        String host = hostPort.substring(0, hostPort.indexOf('/'));
        String database = hostPort.substring(hostPort.indexOf('/') + 1);
        String dbOnly = database.contains("?") ? database.substring(0, database.indexOf('?')) : database;
        boolean local = host.startsWith("127.0.0.1") || host.startsWith("localhost")
                || host.startsWith("::1");
        boolean disposableName = dbOnly.startsWith("ntt_ci") || dbOnly.endsWith("_test")
                || dbOnly.endsWith("_ci") || dbOnly.startsWith("test_");
        assertTrue(local, "Từ chối chạy: host không phải vòng lặp cục bộ (" + host
                + "). Test này gọi clean() và sẽ xóa schema.");
        assertTrue(disposableName, "Từ chối chạy: database '" + dbOnly
                + "' không có tên dạng disposable (ntt_ci*, *_test).");
    }

    private Flyway flyway() {
        return Flyway.configure()
                .dataSource(jdbcUrl, username, password)
                .locations("classpath:db/migration")
                .table("flyway_schema_history")
                .baselineOnMigrate(true)
                .baselineVersion("0")
                // Chỉ an toàn vì assertDisposable() đã chặn database thật.
                .cleanDisabled(false)
                .load();
    }

    @Test
    void emptyDatabaseBuildsFullSchemaAndIsReplayable() throws Exception {
        Flyway flyway = flyway();
        flyway.clean();

        MigrateResult first = flyway.migrate();
        assertEquals(EXPECTED_MIGRATIONS, first.migrationsExecuted,
                "Database trống phải áp dụng toàn bộ chuỗi V1..V" + EXPECTED_MIGRATIONS);

        // Chạy lần hai: không còn gì để áp, và không được fail (idempotent + checksum ổn định).
        MigrateResult second = flyway.migrate();
        assertEquals(0, second.migrationsExecuted, "Migrate lần 2 phải là no-op");

        try (Connection c = connect()) {
            assertTablesExist(c);
            assertAuthBaselineMatchesEntities(c);
            assertTriggersSurvivedFlywayParser(c);
            assertBusinessDriftPoints(c);
            assertHistoryRows(c);
            measureFulltextVersusLike();   // chỉ in số liệu, không assert ngữ nghĩa
            printSchemaEvidence(c);
        }
    }

    /**
     * Các lệch (drift) mà sql/2026-11-19-01-auth-drift-fix.sql từng sửa tay. Nếu baseline V1
     * dựng sai, chính những assert này bắt được — đó là lý do chúng nằm ở đây chứ không chỉ
     * trong check-orm-mapping.py (script đó bỏ qua entity auth vì chỉ quét model/jpa/{qbank,ai,moodle,eval}).
     */
    private void assertAuthBaselineMatchesEntities(Connection c) throws Exception {
        String role = columnType(c, "ntt_admins", "role");
        assertNotNull(role, "ntt_admins.role thiếu -> baseline V1 chưa đủ (login sẽ fail)");
        assertTrue(role.contains("'ADMIN'") && role.contains("'LECTURER'"),
                "role phải là ENUM chữ HOA theo @Enumerated(EnumType.STRING), đọc được: " + role);

        String status = columnType(c, "ntt_admins", "account_status");
        assertTrue(status != null && status.contains("'ACTIVE'") && status.contains("'PENDING'")
                        && status.contains("'LOCKED'") && status.contains("'DISABLED'"),
                "account_status phải đủ 4 giá trị, đọc được: " + status);
        // V12 phải chạy SAU V1: default cuối cùng là ACTIVE, không phải PENDING của drift-fix.
        // MariaDB 10.2+ trả COLUMN_DEFAULT KÈM NHÁY ĐƠN ('ACTIVE'), phải bỏ nháy mới so được.
        String statusDefault = columnDefault(c, "ntt_admins", "account_status");
        assertNotNull(statusDefault, "ntt_admins.account_status không tồn tại");
        assertEquals("ACTIVE", statusDefault.replace("'", "").trim(),
                "DEFAULT account_status phải là ACTIVE sau toàn bộ chuỗi (BE-03), "
                        + "giá trị thật: " + statusDefault);

        assertEquals("varchar", dataType(c, "ntt_auth_audit_logs", "event_type"),
                "event_type phải là VARCHAR, không phải ENUM (bẫy ghi trong 2026-11-14)");
        Integer eventLength = charLength(c, "ntt_auth_audit_logs", "event_type");
        assertNotNull(eventLength, "ntt_auth_audit_logs.event_type không tồn tại");
        assertEquals(30, eventLength.intValue(),
                "độ dài event_type phải khớp @Column(length = 30)");

        assertTrue(indexExists(c, "ntt_admins", "ix_admin_role_status"),
                "thiếu ix_admin_role_status (drift-fix 1.1)");
        assertTrue(indexExists(c, "ntt_courses", "ix_course_faculty_major"),
                "thiếu ix_course_faculty_major (drift-fix 1.7)");
        assertTrue(indexExists(c, "ntt_web_sessions", "ix_session_admin_status"),
                "thiếu ix_session_admin_status (drift-fix 1.6)");
    }

    /**
     * Trigger là lý do phải bỏ DELIMITER $$ (Flyway không hiểu lệnh client). Nếu thân
     * BEGIN..END bị cắt sai thì migrate đã fail trước; assert ở đây còn chắc chắn cả ba
     * trigger tồn tại và gắn đúng bảng, kể cả trigger thay cho CHECK bị MariaDB từ chối.
     */
    private void assertTriggersSurvivedFlywayParser(Connection c) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                // EVENT_OBJECT_TABLE là tên có ở CẢ MariaDB lẫn MySQL; ACTION_TABLE chỉ có
                // ở MySQL và MariaDB báo "Unknown column 'ACTION_TABLE'" (run 6940b8295).
                "SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE "
                        + "FROM information_schema.TRIGGERS "
                        + "WHERE TRIGGER_SCHEMA = DATABASE() "
                        + "AND TRIGGER_NAME IN (?, ?, ?)");
             ResultSet rs = execute(ps, "trg_question_bu_stale", "trg_question_au_stale_suggestions",
                     "trg_topic_no_self_parent")) {
            List<String> found = new ArrayList<>();
            while (rs.next()) {
                found.add(rs.getString(1) + "=" + rs.getString(2) + "@" + rs.getString(3));
            }
            assertTrue(found.contains("trg_question_bu_stale=UPDATE@ntt_questions"),
                    "thiếu BEFORE UPDATE trigger stale hoá câu hỏi: " + found);
            assertTrue(found.contains("trg_question_au_stale_suggestions=UPDATE@ntt_questions"),
                    "thiếu AFTER UPDATE trigger stale hoá suggestion: " + found);
            // chk_topic_no_self_parent từng làm CREATE TABLE ntt_topics fail trên MariaDB 11.4
            // (ERROR 1901: CHECK không được tham chiếu cột AUTO_INCREMENT). Ràng buộc sống lại
            // ở đây, bằng cơ chế trigger.
            assertTrue(found.contains("trg_topic_no_self_parent=UPDATE@ntt_topics"),
                    "thiếu trigger chống topic tự làm cha mình: " + found);
        }
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS "
                        + "WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = ?");
             ResultSet rs = execute(ps, "chk_topic_no_self_parent")) {
            assertTrue(rs.next());
            assertEquals(0, rs.getInt(1),
                    "chk_topic_no_self_parent phải KHÔNG còn (MariaDB không cho CREATE được nó)");
        }
    }

    private void assertBusinessDriftPoints(Connection c) throws Exception {
        String numbering = columnType(c, "ntt_moodle_profiles", "answer_numbering");
        assertNotNull(numbering, "thiếu answer_numbering");
        for (String value : List.of("'none'", "'abc'", "'ABCD'", "'123'", "'iii'", "'IIII'")) {
            assertTrue(numbering.contains(value),
                    "answer_numbering phải có 6 giá trị khớp qtype_multichoice, thiếu " + value
                            + " — đọc được: " + numbering);
        }
        assertNotNull(columnType(c, "ntt_ai_tasks", "claim_token"),
                "ntt_ai_tasks.claim_token thiếu -> worker không fence được task (V11)");
        assertTrue(indexExists(c, "ntt_questions", "ix_q_scope"),
                "thiếu ix_q_scope: danh sách câu hỏi sẽ quét toàn bảng (BE-13)");
        assertTrue(fulltextIndexExists(c, "ntt_questions", "ft_q_title_stem"),
                "V13 phải tạo FULLTEXT index ft_q_title_stem (title, stem)");
        String taskStatus = columnType(c, "ntt_ai_tasks", "status");
        assertNotNull(taskStatus, "ntt_ai_tasks.status không tồn tại");
        assertTrue(taskStatus.contains("'running'"),
                "ntt_ai_tasks.status enum lệch so với AiTaskStatus: " + taskStatus);
    }

    private void assertTablesExist(Connection c) throws Exception {
        List<String> missing = new ArrayList<>();
        for (String table : ENTITY_TABLES) {
            if (!tableExists(c, table)) {
                missing.add(table + " (entity)");
            }
        }
        for (String table : TABLES_WITHOUT_ENTITY) {
            if (!tableExists(c, table)) {
                missing.add(table + " (ops)");
            }
        }
        assertTrue(missing.isEmpty(),
                "Migration không dựng đủ bảng: " + missing);
    }

    private void assertHistoryRows(Connection c) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE success = 1");
             ResultSet rs = ps.executeQuery()) {
            assertTrue(rs.next());
            assertEquals(EXPECTED_MIGRATIONS, rs.getInt(1),
                    "số dòng success trong flyway_schema_history");
        }
        // Không dùng MAX(version): cột version là VARCHAR nên MAX so theo từ điển, '9' > '12'.
        // installed_rank mới là thứ tự áp dụng thật.
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT version FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1");
             ResultSet rs = ps.executeQuery()) {
            assertTrue(rs.next());
            assertEquals("13", rs.getString(1), "migration cuối của chuỗi phải là V13");
        }
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0");
             ResultSet rs = ps.executeQuery()) {
            assertTrue(rs.next());
            assertEquals(0, rs.getInt(1), "không được còn migration thất bại (repair cần thiết)");
        }
        assertFalse(countRows(c, "ntt_admins") > 0,
                "schema mới phải trống — DataInitializer chỉ seed khi APP_SEED_ENABLED=true");
    }

    /**
     * In tình trạng schema thật ra log để người đọc job thấy bằng chứng chứ không chỉ thấy
     * "OK". Đây cũng là cách duy nhất job này để lại dấu vết khi assert fail sớm.
     */
    private void printSchemaEvidence(Connection c) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT TABLE_NAME FROM information_schema.TABLES "
                        + "WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME");
             ResultSet rs = ps.executeQuery()) {
            List<String> tables = new ArrayList<>();
            while (rs.next()) {
                tables.add(rs.getString(1));
            }
            System.out.println("[schema] " + tables.size() + " bảng: " + String.join(", ", tables));
        }
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE "
                        + "FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() "
                        + "ORDER BY TRIGGER_NAME");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                System.out.println("[trigger] " + rs.getString(1) + " " + rs.getString(2)
                        + " on " + rs.getString(3));
            }
        }
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT version, script FROM flyway_schema_history ORDER BY installed_rank");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) {
                System.out.println("[flyway] V" + rs.getString(1) + " " + rs.getString(2));
            }
        }
    }

    /**
     * Số liệu thật cho đồ án về đánh đổi LIKE vs MATCH (BE-15), chạy trên đúng MariaDB 11.4.
     * KHÔNG assert kết quả: đổi câu hỏi tìm kiếm sang MATCH là quyết định hợp đồng API, cần chủ
     * dự án duyệt — ở đây chỉ lấy bằng chứng định lượng. Mọi lỗi ở đây in ra cảnh báo chứ không
     * làm đỏ job (nó không phải một ràng buộc schema).
     */
    private void measureFulltextVersusLike() {
        try (Connection conn = connect()) {
            conn.setAutoCommit(true);
            try (Statement st = conn.createStatement()) {
                st.executeUpdate("INSERT INTO ntt_subjects (subject_code, subject_name)"
                        + " VALUES ('ITE_CI01', 'Mon kiem thu tim kiem')");
                long subjectId;
                try (ResultSet gen = st.executeQuery("SELECT LAST_INSERT_ID()")) {
                    gen.next();
                    subjectId = gen.getLong(1);
                }
                String hash64 = "0".repeat(64);
                String[] stems = {
                        "Machine learning la gi trong he thong quan tri hoc van?",
                        "AI la gi trong CSDL quan he?",
                        "Trac nghiem ve database index va fulltext tim kiem"};
                for (int i = 0; i < stems.length; i++) {
                    st.executeUpdate("INSERT INTO ntt_questions (subject_id, title, stem, option_a,"
                            + " option_b, option_c, option_d, correct_label, content_hash)"
                            + " VALUES (" + subjectId + ", 'Cau hoi " + (i + 1) + "', '" + stems[i]
                            + "', 'A1', 'A2', 'A3', 'A4', 'A', '" + hash64 + "')");
                }
                printCompare(st, "LIKE '%AI%'",
                        "SELECT COUNT(*) FROM ntt_questions WHERE LCASE(stem) LIKE '%ai%'",
                        "MATCH(title,stem) AGAINST('AI')",
                        "SELECT COUNT(*) FROM ntt_questions"
                                + " WHERE MATCH(title, stem) AGAINST('AI' IN NATURAL LANGUAGE MODE)");
                printCompare(st, "LIKE '%database%'",
                        "SELECT COUNT(*) FROM ntt_questions WHERE LCASE(stem) LIKE '%database%'",
                        "MATCH(title,stem) AGAINST('database')",
                        "SELECT COUNT(*) FROM ntt_questions WHERE MATCH(title, stem)"
                                + " AGAINST('database' IN NATURAL LANGUAGE MODE)");
                printCompare(st, "LIKE '%trac nghiem%'",
                        "SELECT COUNT(*) FROM ntt_questions WHERE LCASE(stem) LIKE '%trac nghiem%'",
                        "MATCH(title,stem) AGAINST('trac nghiem')",
                        "SELECT COUNT(*) FROM ntt_questions WHERE MATCH(title, stem)"
                                + " AGAINST('trac nghiem' IN NATURAL LANGUAGE MODE)");
            } finally {
                try (Statement st = conn.createStatement()) {
                    st.executeUpdate("DELETE FROM ntt_questions WHERE subject_id IN"
                            + " (SELECT subject_id FROM ntt_subjects WHERE subject_code = 'ITE_CI01')");
                    st.executeUpdate("DELETE FROM ntt_subjects WHERE subject_code = 'ITE_CI01'");
                }
            }
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM ntt_questions")) {
                rs.next();
                assertEquals(0, rs.getInt(1), "dọn dữ liệu đo đạc phải sạch");
            }
            try (Statement st = conn.createStatement();
                 ResultSet rs = st.executeQuery("SELECT @@innodb_ft_min_token_size")) {
                if (rs.next()) {
                    System.out.println("[fulltext] innodb_ft_min_token_size=" + rs.getInt(1)
                            + " (từ ngắn hơn ngưỡng này MATCH không thấy, LIKE vẫn thấy)");
                }
            }
        } catch (Exception e) {
            System.out.println("[fulltext] KHÔNG đo được: " + e.getMessage());
        }
    }

    private static void printCompare(Statement st, String likeLabel, String likeSql,
                                     String matchLabel, String matchSql) throws Exception {
        try (ResultSet a = st.executeQuery(likeSql); ResultSet b = st.executeQuery(matchSql)) {
            a.next();
            b.next();
            System.out.println("[fulltext] " + likeLabel + " = " + a.getInt(1) + " dòng | "
                    + matchLabel + " = " + b.getInt(1) + " dòng");
        }
    }

    private static boolean fulltextIndexExists(Connection c, String table, String index)
            throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()"
                        + " AND TABLE_NAME = ? AND INDEX_NAME = ? AND INDEX_TYPE = 'FULLTEXT'");
             ResultSet rs = execute(ps, table, index)) {
            return rs.next();
        }
    }

    // ---------------------------------------------------------------- helpers

    private Connection connect() throws Exception {
        return DriverManager.getConnection(jdbcUrl, username, password);
    }

    private static ResultSet execute(PreparedStatement ps, String... args) throws Exception {
        for (int i = 0; i < args.length; i++) {
            ps.setString(i + 1, args[i]);
        }
        return ps.executeQuery();
    }

    private static boolean tableExists(Connection c, String table) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT 1 FROM information_schema.TABLES "
                        + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?");
             ResultSet rs = execute(ps, table)) {
            return rs.next();
        }
    }

    private static boolean indexExists(Connection c, String table, String index) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT 1 FROM information_schema.STATISTICS "
                        + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?");
             ResultSet rs = execute(ps, table, index)) {
            return rs.next();
        }
    }

    private static String columnType(Connection c, String table, String column) throws Exception {
        return scalar(c, "SELECT COLUMN_TYPE FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?", table, column);
    }

    private static String dataType(Connection c, String table, String column) throws Exception {
        return scalar(c, "SELECT DATA_TYPE FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?", table, column);
    }

    private static String columnDefault(Connection c, String table, String column) throws Exception {
        return scalar(c, "SELECT COLUMN_DEFAULT FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?", table, column);
    }

    private static Integer charLength(Connection c, String table, String column) throws Exception {
        String value = scalar(c, "SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS "
                + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?", table, column);
        return value == null ? null : Integer.valueOf(value);
    }

    private static String scalar(Connection c, String sql, String table, String column) throws Exception {
        try (PreparedStatement ps = c.prepareStatement(sql);
             ResultSet rs = execute(ps, table, column)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    private static long countRows(Connection c, String table) throws Exception {
        // Tên bảng đến từ hằng số nội bộ, không từ input người dùng.
        try (PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM `" + table + "`");
             ResultSet rs = ps.executeQuery()) {
            return rs.next() ? rs.getLong(1) : 0L;
        }
    }
}
