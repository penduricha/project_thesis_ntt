package com.example.be_web_qbank.chat.security;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ChatRequestBodyLimitFilterTest {
    private final ChatRequestBodyLimitFilter filter = new ChatRequestBodyLimitFilter();

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void rejectsOversizedDeclaredBodyWithoutReadingIt() throws Exception {
        authenticate();
        var request = new MockHttpServletRequest("POST", "/mobile/chat/conversations/7/messages") {
            @Override
            public long getContentLengthLong() {
                return ChatRequestBodyLimitFilter.MAX_BODY_BYTES + 1L;
            }

            @Override
            public jakarta.servlet.ServletInputStream getInputStream() {
                throw new AssertionError("Declared oversized body must be rejected before read");
            }
        };
        request.setServletPath("/mobile/chat/conversations/7/messages");
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(413, response.getStatus());
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertNull(chain.getRequest());
    }

    @Test
    void capsUnknownLengthChunkedBodyBeforePassingToMvc() throws Exception {
        authenticate();
        var request = new MockHttpServletRequest("POST", "/mobile/chat/conversations/7/messages") {
            @Override
            public long getContentLengthLong() {
                return -1;
            }
        };
        request.setServletPath("/mobile/chat/conversations/7/messages");
        request.setContent(new byte[ChatRequestBodyLimitFilter.MAX_BODY_BYTES + 1]);
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(413, response.getStatus());
        assertNull(chain.getRequest());
    }

    @Test
    void buffersBoundedBodyAndPreservesBytesForMvc() throws Exception {
        authenticate();
        byte[] expected = "{\"clientMsgId\":\"c1\",\"content\":\"xin chào\"}"
                .getBytes(StandardCharsets.UTF_8);
        var request = new MockHttpServletRequest("POST", "/mobile/chat/conversations/7/messages");
        request.setServletPath("/mobile/chat/conversations/7/messages");
        request.setContent(expected);
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(200, response.getStatus());
        var forwarded = (jakarta.servlet.http.HttpServletRequest) chain.getRequest();
        assertEquals(expected.length, forwarded.getContentLengthLong());
        assertEquals(new String(expected, StandardCharsets.UTF_8),
                new String(forwarded.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
    }

    @Test
    void unauthenticatedBodyIsNotBufferedByThisFilter() throws Exception {
        var request = new MockHttpServletRequest("POST", "/mobile/chat/conversations/7/messages") {
            @Override
            public long getContentLengthLong() {
                return ChatRequestBodyLimitFilter.MAX_BODY_BYTES + 1L;
            }

            @Override
            public jakarta.servlet.ServletInputStream getInputStream() {
                throw new AssertionError("Unauthenticated request must remain unread");
            }
        };
        request.setServletPath("/mobile/chat/conversations/7/messages");
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();

        filter.doFilter(request, response, chain);

        assertEquals(200, response.getStatus());
        assertTrue(chain.getRequest() == request);
    }

    @Test
    void skipsNonBodyMethods() throws Exception {
        authenticate();
        var request = new MockHttpServletRequest("GET", "/mobile/chat/conversations") {
            @Override
            public jakarta.servlet.ServletInputStream getInputStream() {
                throw new AssertionError("GET body must not be read");
            }
        };
        request.setServletPath("/mobile/chat/conversations");
        var chain = new MockFilterChain();

        filter.doFilter(request, new MockHttpServletResponse(), chain);

        assertTrue(chain.getRequest() == request);
    }

    private static void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(7L, null, List.of()));
    }
}
