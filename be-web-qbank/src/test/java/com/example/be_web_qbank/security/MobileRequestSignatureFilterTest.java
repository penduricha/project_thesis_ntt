package com.example.be_web_qbank.security;

import jakarta.servlet.ServletException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Test chữ ký HMAC request mobile. Không dựng Spring context: filter là POJO,
 * chạy nhanh và không cần Redis/MariaDB thật.
 */
class MobileRequestSignatureFilterTest {

    private static final String SECRET = "0123456789abcdef0123456789abcdef-32-chars";
    private static final String NONCE = "5b8f1c2e-9a7d-4e6f-8b3c-1d2e3f4a5b6c";

    private final ValueOperations<String, String> values = mock(ValueOperations.class);
    private final StringRedisTemplate redis = mock(StringRedisTemplate.class);

    /**
     * Stub mặc định đặt ở BeforeEach, KHÔNG đặt trong filter(...): nếu đặt trong filter thì
     * gọi filter(true) ở cuối test sẽ ghi đè lại stub riêng của test (replay/Redis lỗi)
     * và test trở nên vô nghĩa — đúng cái bẫy mà phiên bản đầu tiên của file này gặp.
     */
    @BeforeEach
    @SuppressWarnings("unchecked")
    void stubFreshNonce() {
        when(redis.opsForValue()).thenReturn(values);
        when(values.setIfAbsent(anyString(), anyString(), any(Duration.class))).thenReturn(true);
    }

    private MobileRequestSignatureFilter filter(boolean enabled) {
        return new MobileRequestSignatureFilter(enabled, SECRET, 120, 1024 * 1024, "/mobile/", redis);
    }

    private MockHttpServletRequest request(String method, String servletPath, String body) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, servletPath);
        // Server dựng URI từ requestURI; mô phỏng context-path "/api".
        request.setRequestURI("/api" + servletPath);
        request.setServletPath(servletPath);
        request.setContentType("application/json");
        request.setContent(body.getBytes(StandardCharsets.UTF_8));
        return request;
    }

    private void sign(MockHttpServletRequest request, String body, long timestamp, String nonce, String secret)
            throws Exception {
        String canonical = request.getMethod() + "|" + request.getRequestURI() + "|" + timestamp + "|"
                + nonce + "|" + body;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        request.addHeader(MobileRequestSignatureFilter.HEADER_TIMESTAMP, Long.toString(timestamp));
        request.addHeader(MobileRequestSignatureFilter.HEADER_NONCE, nonce);
        request.addHeader(MobileRequestSignatureFilter.HEADER_SIGNATURE,
                HexFormat.of().formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8))));
    }

    private MockHttpServletResponse run(MobileRequestSignatureFilter filter, MockHttpServletRequest request)
            throws ServletException, IOException {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    @Test
    void canonicalStringMatchesClientContract() {
        // Dart dựng: '$method|$path|$timestamp|$nonce|$body' — đổi thứ tự là vỡ tương thích.
        String body = "{\"adminId\":1}";
        assertEquals("POST|/api/mobile/admin/auth/login|1700000000000|abc|" + body,
                MobileRequestSignatureFilter.canonical("POST", "/api/mobile/admin/auth/login",
                        "1700000000000", "abc", body.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void disabledFilterLetsEverythingThrough() throws Exception {
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/login", "{\"adminId\":1}");
        MockHttpServletResponse response = run(filter(false), request);
        assertEquals(200, response.getStatus(), "tắt signing thì không chặn gì");
    }

    @Test
    void nonMobileAndSafeMethodsAreNotSigned() throws Exception {
        MockHttpServletRequest web = request("POST", "/web/admin/questions", "{\"x\":1}");
        assertEquals(200, run(filter(true), web).getStatus());
        MockHttpServletRequest get = request("GET", "/mobile/chat/conversations", "");
        assertEquals(200, run(filter(true), get).getStatus());
    }

    @Test
    void missingSignatureHeadersRejected() throws Exception {
        MockHttpServletResponse response =
                run(filter(true), request("POST", "/mobile/admin/auth/login", "{\"adminId\":1}"));
        assertEquals(401, response.getStatus());
        assertTrue(response.getContentAsString().contains("SIGNATURE_REQUIRED"));
    }

    @Test
    void validSignaturePassesAndBodyIsReplayable() throws Exception {
        String body = "{\"adminId\":2500021775,\"password\":\"x\"}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/login", body);
        sign(request, body, System.currentTimeMillis(), NONCE, SECRET);

        StringBuilder seen = new StringBuilder();
        MockFilterChain chain = new MockFilterChain() {
            @Override
            public void doFilter(jakarta.servlet.ServletRequest req, jakarta.servlet.ServletResponse res)
                    throws IOException {
                try (var in = req.getInputStream()) {
                    seen.append(new String(in.readAllBytes(), StandardCharsets.UTF_8));
                }
            }
        };
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter(true).doFilter(request, response, chain);

        assertEquals(200, response.getStatus());
        assertEquals(body, seen.toString(), "body đã đọc để ký phải được phát lại cho MVC/Jackson");
        verify(values).setIfAbsent(eq("auth:nonce:" + NONCE), eq("1"), eq(Duration.ofSeconds(240)));
    }

    @Test
    void tamperedBodyRejected() throws Exception {
        String signed = "{\"adminId\":1}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/login", "{\"adminId\":2}");
        sign(request, signed, System.currentTimeMillis(), NONCE, SECRET);
        MockHttpServletResponse response = run(filter(true), request);
        assertEquals(401, response.getStatus());
        assertTrue(response.getContentAsString().contains("SIGNATURE_INVALID"));
    }

    @Test
    void wrongSecretRejected() throws Exception {
        String body = "{\"adminId\":1}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/login", body);
        sign(request, body, System.currentTimeMillis(), NONCE, "another-secret-value-that-is-long-enough-x");
        assertTrue(run(filter(true), request).getContentAsString().contains("SIGNATURE_INVALID"));
    }

    @Test
    void staleTimestampRejected() throws Exception {
        String body = "{}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/logout", body);
        sign(request, body, System.currentTimeMillis() - Duration.ofMinutes(30).toMillis(), NONCE, SECRET);
        MockHttpServletResponse response = run(filter(true), request);
        assertTrue(response.getContentAsString().contains("SIGNATURE_EXPIRED"));
    }

    @Test
    void replayedNonceRejectedAndNotForwarded() throws Exception {
        when(values.setIfAbsent(anyString(), anyString(), any(Duration.class))).thenReturn(false);
        String body = "{}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/logout", body);
        sign(request, body, System.currentTimeMillis(), NONCE, SECRET);
        MockHttpServletResponse response = run(filter(true), request);
        assertEquals(401, response.getStatus());
        assertTrue(response.getContentAsString().contains("SIGNATURE_REPLAY"));
    }

    @Test
    void redisOutageFailsClosed() throws Exception {
        when(values.setIfAbsent(anyString(), anyString(), any(Duration.class)))
                .thenThrow(new RedisConnectionFailureException("offline"));
        String body = "{}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/logout", body);
        sign(request, body, System.currentTimeMillis(), NONCE, SECRET);
        MockHttpServletResponse response = run(filter(true), request);
        assertEquals(503, response.getStatus(), "không kiểm tra được anti-replay thì từ chối, không cho qua");
        assertTrue(response.getContentAsString().contains("SIGNATURE_STORE_UNAVAILABLE"));
    }

    @Test
    void malformedNonceRejected() throws Exception {
        String body = "{}";
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/logout", body);
        sign(request, body, System.currentTimeMillis(), "short", SECRET);
        assertTrue(run(filter(true), request).getContentAsString().contains("SIGNATURE_INVALID"));
    }

    @Test
    void oversizedBodyRejected() throws Exception {
        String body = "x".repeat(4096);
        MockHttpServletRequest request = request("POST", "/mobile/admin/auth/login", body);
        sign(request, body, System.currentTimeMillis(), NONCE, SECRET);
        MobileRequestSignatureFilter smallLimit = new MobileRequestSignatureFilter(
                true, SECRET, 120, 512, "/mobile/", redis);
        MockHttpServletResponse response = run(smallLimit, request);
        assertEquals(413, response.getStatus());
        verify(redis, never()).delete(anyString());
    }
}
