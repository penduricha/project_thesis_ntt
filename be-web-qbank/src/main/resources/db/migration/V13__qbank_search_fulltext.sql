-- ============================================================================================
-- V13 — FULLTEXT index ĐÚNG CẶP CỘT mà ứng dụng thật sự lọc (title + stem)
--
-- Bối cảnh (BE-15):
--   * QuestionSpecs.filter() tìm keyword bằng LIKE trên (title, stem):
--       cb.like(cb.lower(root.get("stem")), '%kw%')  OR  cb.like(cb.lower(root.get("title")), '%kw%')
--     (be-web-qbank/src/main/java/.../service/qbank/QuestionSpecs.java:51-57)
--   * V3__business_tables.sql đã có FULLTEXT `ft_q_text (stem, option_a..option_d)` — nhưng
--     nó KHÔNG khớp ngữ nghĩa tìm kiếm của app: ft_q_text quét cả 4 phương án, còn app thì bỏ
--     qua phương án và lại tìm thêm `title`. Dùng lại ft_q_text sẽ đổi kết quả trả về mà không
--     ai quyết định việc đó.
--   * Hệ quả hiệu năng: LIKE '%kw%' không dùng được index nào -> quét toàn bảng ntt_questions.
--
-- V13 tách riêng một index cho đúng (title, stem) để khi nào chuyển sang MATCH ... AGAINST thì
-- có thứ mà dùng, và để ft_q_text vẫn còn cho các truy vấn "tìm cả trong phương án".
--
-- NHỮNG ĐIỀU PHẢI BIẾT TRƯỚC KHI ĐỔI CÂU HỎI TỪ LIKE SANG MATCH (chưa đổi ở đây, có chủ đích):
--   1. innodb_ft_min_token_size mặc định = 3 => từ khoá 1-2 ký tự ("AI", "MT", "C") MATCH không
--     thấy gì, trong khi LIKE vẫn thấy. Đây đúng loại từ khoá sinh viên hay gõ
--     (ghi chú sẵn ở docs/review-csdl-v4-chot-vs-code.md:195). Muốn đổi phải SET GLOBAL +
--     KHỞI ĐỘNG LẠI InnoDB và rebuild index — đây là việc của DBA, KHÔNG phải migration, và
--     tài khoản ứng dụng (sql/ops/grants.sql) không có quyền.
--   2. MATCH/NATURAL LANGUAGE xếp hạng theo relevance, không trả "mọi dòng chứa chuỗi con":
--     tìm "trắc nghiệm" sẽ KHÔNG ra dòng chứa "trắc_nghiệm"/"trắc nghiệm" khác dấu.
--   3. BOOLEAN MODE diễn giải ký tự người dùng gõ: + - > < ( ) ~ * " là toán tử. Người dùng dán
--     một công thức có "-" sẽ bị hiểu nhầm thành NOT.
--   => Phương án an toàn cho đồ án: giữ LIKE cho từ ngắn & ký tự đặc biệt, dùng MATCH cho từ dài
--      >= 3 ký tự không chứa toán tử, rồi sắp xếp lại theo relevance. Quyết định đó chạm hợp đồng
--      API tìm kiếm (qbank-console-vue3) nên cần chủ sở hữu dự án duyệt, không âm thầm đổi.
--
-- Idempotent: ADD ... FULLTEXT INDEX IF NOT EXISTS (MariaDB hỗ trợ), chạy lại vô hại.
-- ============================================================================================

ALTER TABLE ntt_questions
    ADD FULLTEXT INDEX IF NOT EXISTS ft_q_title_stem (title, stem);

-- Kiểm chứng:
--   SHOW INDEX FROM ntt_questions WHERE Index_name = 'ft_q_title_stem';  -> Index_type FULLTEXT
-- Giải phóng nếu cần (không nằm trong migration này):
--   ALTER TABLE ntt_questions DROP INDEX ft_q_title_stem;
