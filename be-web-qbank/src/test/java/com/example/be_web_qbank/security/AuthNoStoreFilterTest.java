package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AuthNoStoreFilterTest {
    @Test
    void marksAllAuthResponsesNoStoreBeforeDownstreamFiltersRun() throws Exception {
        AuthNoStoreFilter filter = new AuthNoStoreFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/mobile/admin/auth/login/auto/refresh-token");
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = (req, res) -> {
            var downstream = (MockHttpServletResponse) res;
            assertEquals("no-store, no-cache, must-revalidate, max-age=0", downstream.getHeader("Cache-Control"));
            downstream.setStatus(200);
        };

        filter.doFilter(request, response, chain);

        assertEquals("no-store, no-cache, must-revalidate, max-age=0", response.getHeader("Cache-Control"));
        assertEquals("no-cache", response.getHeader("Pragma"));
        assertEquals("0", response.getHeader("Expires"));
    }

    @Test
    void marksOneUseChatTicketResponsesNoStore() throws Exception {
        AuthNoStoreFilter filter = new AuthNoStoreFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/mobile/chat/ws-ticket");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertEquals("no-store, no-cache, must-revalidate, max-age=0", response.getHeader("Cache-Control"));
    }

    @Test
    void marksChatMessageResponsesNoStore() throws Exception {
        AuthNoStoreFilter filter = new AuthNoStoreFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/mobile/chat/conversations/9/messages");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertEquals("no-store, no-cache, must-revalidate, max-age=0", response.getHeader("Cache-Control"));
    }

    @Test
    void marksTwoFactorResponsesNoStore() throws Exception {
        AuthNoStoreFilter filter = new AuthNoStoreFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/web/admin/2fa/status");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        assertEquals("no-store, no-cache, must-revalidate, max-age=0", response.getHeader("Cache-Control"));
    }

    @Test
    void leavesUnrelatedResponsesAlone() throws Exception {
        AuthNoStoreFilter filter = new AuthNoStoreFilter();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/web/admin/information/basic");
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        org.junit.jupiter.api.Assertions.assertNull(response.getHeader("Cache-Control"));
    }
}
