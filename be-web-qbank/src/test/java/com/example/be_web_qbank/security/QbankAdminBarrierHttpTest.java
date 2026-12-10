package com.example.be_web_qbank.security;

import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Exercises the actual SecurityConfig filter chain, not ownership, JWT or database integration. */
@WebMvcTest(
        controllers = QbankAdminBarrierHttpTest.GuardController.class,
        properties = "app.cors.allowed-origins=http://qbank.test")
// Do not load BeWebAdminApplication: its explicit JPA/Redis repository scanning
// requires real persistence beans that are intentionally absent in this MVC slice.
@ContextConfiguration(classes = {SecurityConfig.class, QbankAdminBarrierHttpTest.GuardController.class})
class QbankAdminBarrierHttpTest {
    @RestController
    static class GuardController {
        @RequestMapping({"/web/admin/questions/42", "/web/admin/questions/42/revisions",
                "/web/admin/ai/jobs/other", "/web/admin/ai/nodes", "/web/admin/catalog/subjects/42",
                "/web/admin/catalog/issue-types", "/web/admin/dashboard/summary",
                "/web/admin/subject-assignments/42", "/web/admin/ai/suggestions/1/decision",
                "/web/admin/auth/login", "/actuator/health/readiness", "/actuator/metrics"})
        String endpoint() { return "guard passed"; }
    }

    @Autowired MockMvc mvc;
    @MockBean AdminJwtTokenProvider tokens;
    @MockBean AdminTokenService sessions;
    @MockBean AdminRepository admins;
    @MockBean AuthenticationRateLimiter limiter;

    @Test void anonymousIsRejectedExceptHealthReadiness() throws Exception {
        mvc.perform(get("/web/admin/questions/42")).andExpect(status().isUnauthorized());
        mvc.perform(get("/actuator/metrics")).andExpect(status().isUnauthorized());
        mvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
    }

    @Test @WithMockUser(roles = "LECTURER")
    void lecturerCannotReadOrMutateGuessedIds() throws Exception {
        mvc.perform(get("/web/admin/questions/42")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/questions/42/revisions")).andExpect(status().isForbidden());
        mvc.perform(put("/web/admin/questions/42")).andExpect(status().isForbidden());
        mvc.perform(delete("/web/admin/questions/42")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/ai/jobs/other")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/ai/nodes")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/catalog/subjects/42")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/dashboard/summary")).andExpect(status().isForbidden());
        mvc.perform(post("/web/admin/subject-assignments/42")).andExpect(status().isForbidden());
        mvc.perform(get("/actuator/metrics")).andExpect(status().isForbidden());
    }

    @Test @WithMockUser(roles = "ADMIN")
    void administratorPassesTheRouteBarrier() throws Exception {
        mvc.perform(get("/web/admin/questions/42")).andExpect(status().isOk());
        mvc.perform(put("/web/admin/questions/42")).andExpect(status().isOk());
        mvc.perform(get("/web/admin/ai/jobs/other")).andExpect(status().isOk());
        mvc.perform(get("/web/admin/ai/nodes")).andExpect(status().isOk());
        mvc.perform(get("/web/admin/catalog/subjects/42")).andExpect(status().isOk());
        mvc.perform(get("/web/admin/dashboard/summary")).andExpect(status().isOk());
        mvc.perform(post("/web/admin/subject-assignments/42")).andExpect(status().isOk());
        mvc.perform(get("/actuator/metrics")).andExpect(status().isOk());
    }

    /**
     * Issue #27: {@code AiJobController} từng mở {@code hasAnyRole('ADMIN','LECTURER')} trong khi
     * SecurityConfig chặn ADMIN-only -> hai tầng mâu thuẫn. Nay một chính sách duy nhất: LECTURER
     * không đọc được, và quan trọng hơn là không <em>gửi</em> được yêu cầu AI kiểm tra.
     */
    @Test @WithMockUser(roles = "LECTURER")
    void lecturerCannotSubmitAiWork() throws Exception {
        mvc.perform(post("/web/admin/ai/suggestions/1/decision")).andExpect(status().isForbidden());
        mvc.perform(get("/web/admin/catalog/issue-types")).andExpect(status().isForbidden());
    }

    @Test @WithMockUser(roles = "ADMIN")
    void administratorCanSubmitAiWorkAndReadCatalog() throws Exception {
        mvc.perform(post("/web/admin/ai/suggestions/1/decision")).andExpect(status().isOk());
        mvc.perform(get("/web/admin/catalog/issue-types")).andExpect(status().isOk());
    }

    /**
     * Issue #20: {@code OPTIONS /** permitAll()} từng biến mọi đường dẫn thành "không cần xác thực"
     * với bất kỳ request nào mang phương thức OPTIONS. Nay OPTIONS chỉ được permitAll trên đúng các
     * endpoint auth; mọi đường dẫn khác vẫn phải qua hàng rào xác thực.
     *
     * <p>Phần preflight <em>có</em> trả lời được mà không cần token (đó là cách CORS hoạt động:
     * trình duyệt hỏi cấu hình, không hỏi dữ liệu). Điểm cần chứng minh ở đây là preflight không
     * không phải cửa sau — chính request đó bằng GET/POST vẫn 401/403.
     */
    @Test
    void optionsOnProtectedPathNoLongerBypassesAuthentication() throws Exception {
        mvc.perform(options("/web/admin/questions/42")).andExpect(status().isUnauthorized());
        mvc.perform(options("/web/admin/dashboard/summary")).andExpect(status().isUnauthorized());
        mvc.perform(options("/web/admin/subject-assignments/42")).andExpect(status().isUnauthorized());
        // Đường dẫn auth vẫn được phép OPTIONS (preflight của login/logout phải chạy được):
        // GuardController có map /web/admin/auth/login nên 200 = hàng rào đã cho đi qua,
        // trong khi cùng request trên /web/admin/questions/42 ở trên là 401.
        mvc.perform(options("/web/admin/auth/login")).andExpect(status().isOk());
    }

    @Test @WithMockUser(roles = "LECTURER")
    void optionsFromLecturerStillHitsTheRoleBarrier() throws Exception {
        mvc.perform(options("/web/admin/questions/42")).andExpect(status().isForbidden());
    }

    /**
     * Preflight hợp lệ chỉ được duyệt cho origin đã cấu hình, và không bao giờ trả dữ liệu.
     * {@code app.cors.allowed-origins=http://qbank.test} đặt ở {@code @WebMvcTest} phía trên.
     */
    @Test
    void preflightIsAnsweredByCorsConfigNotByAnAuthenticationBypass() throws Exception {
        mvc.perform(options("/web/admin/questions/42")
                        .header("Origin", "http://qbank.test")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://qbank.test"));
        // Cùng đường dẫn, không có Origin/ACRM -> không phải preflight -> về đúng hàng rào xác thực.
        mvc.perform(get("/web/admin/questions/42")).andExpect(status().isUnauthorized());
        mvc.perform(options("/web/admin/questions/42")
                        .header("Origin", "http://evil.example")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }
}
