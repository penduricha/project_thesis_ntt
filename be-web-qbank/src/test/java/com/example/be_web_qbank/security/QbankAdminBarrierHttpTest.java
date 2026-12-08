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
                "/web/admin/dashboard/summary", "/web/admin/subject-assignments/42",
                "/actuator/health/readiness", "/actuator/metrics"})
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
}
