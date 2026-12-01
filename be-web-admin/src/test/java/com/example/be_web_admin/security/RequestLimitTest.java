package com.example.be_web_admin.security;

import com.example.be_web_admin.chat.exception.ChatException;
import com.example.be_web_admin.chat.service.ChatRateLimiter;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class RequestLimitTest {
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    @Test void chatRedisOutageDeniesAllProtectedActions() {
        var redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any())).thenThrow(new RuntimeException("secret"));
        var limiter = new ChatRateLimiter(redis);
        for (String action : List.of("send", "ticket", "search", "new")) {
            ChatException ex = assertThrows(ChatException.class, () -> limiter.check(action, 1L, 10, 60));
            assertEquals(503, ex.getStatus().value());
            assertFalse(ex.getMessage().contains("secret"));
        }
    }

    @Test void chatReturns429WithTtl() {
        var redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(RedisScript.class), anyList(), any(), any())).thenReturn(19L);
        ChatException ex = assertThrows(ChatException.class, () -> new ChatRateLimiter(redis).check("send", 1L, 10, 60));
        assertEquals(429, ex.getStatus().value());
        assertEquals(19L, ex.getRetryAfterSeconds());
    }

    @Test void qbankUsesAuthenticatedIdAndRejectsBeforeChain() throws Exception {
        var limiter = mock(AuthenticationRateLimiter.class);
        when(limiter.reserve(eq("qbank-import"), eq(12L), eq(5), any(Duration.class))).thenReturn(42L);
        var filter = new QbankRequestLimitFilter(limiter);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(12L, null, List.of()));
        var request = new MockHttpServletRequest("POST", "/web/admin/questions/import");
        request.setServletPath("/web/admin/questions/import");
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(429, response.getStatus());
        assertEquals("42", response.getHeader("Retry-After"));
        assertNull(chain.getRequest());
        verify(limiter).reserve(eq("qbank-import"), eq(12L), eq(5), any(Duration.class));
    }

    @Test void importConcurrencyIsBoundedAndSlotsAreReleased() throws Exception {
        var limiter = mock(AuthenticationRateLimiter.class);
        var filter = new QbankRequestLimitFilter(limiter);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(12L, null, List.of()));
        var third = new MockHttpServletResponse();
        filter.doFilter(importRequest(), new MockHttpServletResponse(), (firstReq, firstRes) ->
            filter.doFilter(importRequest(), new MockHttpServletResponse(), (secondReq, secondRes) ->
                filter.doFilter(importRequest(), third, new MockFilterChain())));
        assertEquals(429, third.getStatus());
        assertEquals("5", third.getHeader("Retry-After"));
        var after = new MockHttpServletResponse();
        var accepted = new MockFilterChain();
        filter.doFilter(importRequest(), after, accepted);
        assertEquals(200, after.getStatus());
        assertNotNull(accepted.getRequest());
    }

    private static MockHttpServletRequest importRequest() {
        var request = new MockHttpServletRequest("POST", "/web/admin/questions/import");
        request.setServletPath("/web/admin/questions/import");
        return request;
    }

    @Test void oversizedDeclaredImportRejectedBeforeReading() throws Exception {
        var filter = new QbankRequestLimitFilter(mock(AuthenticationRateLimiter.class));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(12L, null, List.of()));
        var request = new MockHttpServletRequest("POST", "/web/admin/questions/import") {
            @Override public long getContentLengthLong() { return QbankRequestLimitFilter.MAX_IMPORT_BYTES + 1L; }
            @Override public jakarta.servlet.ServletInputStream getInputStream() { throw new AssertionError("must not read"); }
        };
        request.setServletPath("/web/admin/questions/import");
        var response = new MockHttpServletResponse();
        var chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        assertEquals(413, response.getStatus());
        assertNull(chain.getRequest());
    }

    @Test void unknownLengthImportIsReadWithABoundAndSmallBodyReachesMvc() throws Exception {
        var filter = new QbankRequestLimitFilter(mock(AuthenticationRateLimiter.class));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(12L, null, List.of()));
        var oversized = new MockHttpServletRequest("POST", "/web/admin/questions/import") {
            @Override public long getContentLengthLong() { return -1; }
        };
        oversized.setServletPath("/web/admin/questions/import");
        oversized.setContent(new byte[QbankRequestLimitFilter.MAX_IMPORT_BYTES + 1]);
        var response = new MockHttpServletResponse();
        var rejected = new MockFilterChain();
        filter.doFilter(oversized, response, rejected);
        assertEquals(413, response.getStatus());
        assertNull(rejected.getRequest());

        var small = importRequest();
        small.setContent("{\"questions\":[]}".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var passed = new MockFilterChain();
        var ok = new MockHttpServletResponse();
        filter.doFilter(small, ok, passed);
        assertEquals(200, ok.getStatus());
        assertEquals("{\"questions\":[]}", new String(passed.getRequest().getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
    }

    @Test void limiterFailureIs503() throws Exception {
        var limiter = mock(AuthenticationRateLimiter.class);
        when(limiter.reserve(anyString(), anyLong(), anyInt(), any(Duration.class)))
                .thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(12L, null, List.of()));
        var request = new MockHttpServletRequest("GET", "/web/admin/questions");
        request.setServletPath("/web/admin/questions");
        var response = new MockHttpServletResponse();
        new QbankRequestLimitFilter(limiter).doFilter(request, response, new MockFilterChain());
        assertEquals(503, response.getStatus());
    }
}
