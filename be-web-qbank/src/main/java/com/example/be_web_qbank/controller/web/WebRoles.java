package com.example.be_web_qbank.controller.web;

/**
 * Method-level role expressions. They do not enforce lecturer subject scope.
 *
 * <p>SecurityConfig áp dụng rào cản ADMIN-only cho /web/admin/questions|ai|catalog|dashboard.
 * Trước đây controller lại mở {@code hasAnyRole('ADMIN','LECTURER')} — hai tầng mâu thuẫn
 * nhau và expression STAFF trở thành code chết (URL đã chặn trước khi tới method).
 * Nay controller dùng ADMIN để một chính sách duy nhất, dễ đọc, và trùng khớp
 * QbankAdminBarrierHttpTest.</p>
 *
 * <p>Khi nào audit scope xong mới đổi lại STAFF: bật đồng thời (1) bỏ rào cản trong
 * SecurityConfig, (2) integration test với Spring + JPA + Redis + MariaDB cho từng route,
 * (3) kiểm tra SubjectAssignment thật. Khi đó {@link #STAFF} là chỗ dùng lại.</p>
 */
public final class WebRoles {
    /** Reserved for the lecturer rollout; NOT referenced until the barrier is removed. */
    public static final String STAFF = "hasAnyRole('ADMIN', 'LECTURER')";
    public static final String ADMIN = "hasRole('ADMIN')";

    private WebRoles() {
    }
}
