package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AuthRequestBodyLimitFilterTest {
    @Test
    void rejectsOversizedAuthPayloadBeforeDownstreamParsing() throws Exception {
        AuthRequestBodyLimitFilter filter = new AuthRequestBodyLimitFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/web/admin/auth/login");
        request.setContextPath("/api");
        request.setServletPath("/web/admin/auth/login");
        request.setContent(new byte[AuthRequestBodyLimitFilter.MAX_BODY_BYTES + 1]);
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain shouldNotRun = (req, res) -> { throw new AssertionError("body must be rejected before MVC"); };

        filter.doFilter(request, response, shouldNotRun);

        assertEquals(413, response.getStatus());
        assertEquals("no-store", response.getHeader("Cache-Control"));
    }

    @Test
    void rejectsOversizedChunkedAuthPayloadWithoutContentLength() throws Exception {
        AuthRequestBodyLimitFilter filter = new AuthRequestBodyLimitFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/mobile/admin/auth/login");
        request.setServletPath("/mobile/admin/auth/login");
        request.setContent(new byte[AuthRequestBodyLimitFilter.MAX_BODY_BYTES + 1]);
        request.setContentLength(-1);
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain shouldNotRun = (req, res) -> { throw new AssertionError("oversized chunked body must be rejected"); };

        filter.doFilter(request, response, shouldNotRun);

        assertEquals(413, response.getStatus());
    }
}
