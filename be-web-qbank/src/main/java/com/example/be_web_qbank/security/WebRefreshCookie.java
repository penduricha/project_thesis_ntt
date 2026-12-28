package com.example.be_web_qbank.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Arrays;

/** Keeps the long-lived WEB refresh credential out of JavaScript-readable storage. */
@Component
public final class WebRefreshCookie {
    public static final String COOKIE_NAME = "QBANK_WEB_REFRESH";
    public static final String DEFAULT_PATH = "/api/web/admin/auth/";
    public static final String PROTOCOL_HEADER = "X-Qbank-Session-Protocol";
    public static final String COOKIE_PROTOCOL = "cookie-v1";

    private static final Duration MAX_AGE = Duration.ofDays(7);
    private final boolean secure;
    private final String path;

    public WebRefreshCookie(
            @Value("${app.auth.web-refresh-cookie-secure:true}") boolean secure,
            @Value("${server.servlet.context-path:/api}") String contextPath) {
        this.secure = secure;
        String normalized = contextPath == null ? "" : contextPath.trim();
        if (normalized.isEmpty() || "/".equals(normalized)) normalized = "";
        else normalized = "/" + normalized.replaceAll("^/+|/+$", "");
        this.path = normalized + "/web/admin/auth/";
    }

    public String read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        return Arrays.stream(cookies)
                .filter(cookie -> COOKIE_NAME.equals(cookie.getName()))
                .map(Cookie::getValue)
                .filter(value -> value != null && !value.isBlank())
                .findFirst()
                .orElse(null);
    }

    public boolean hasCookie(HttpServletRequest request) {
        return read(request) != null;
    }

    public boolean isCookieProtocol(HttpServletRequest request) {
        return COOKIE_PROTOCOL.equals(request.getHeader(PROTOCOL_HEADER));
    }

    public void set(HttpServletResponse response, String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            throw new IllegalArgumentException("A refresh token is required to set the WEB cookie");
        }
        response.addHeader(HttpHeaders.SET_COOKIE, cookie(refreshToken, MAX_AGE).toString());
    }

    public void clear(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString());
    }

    String pathForTest() { return path; }
    boolean secureForTest() { return secure; }

    private ResponseCookie cookie(String value, Duration maxAge) {
        return ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path(path)
                .maxAge(maxAge)
                .build();
    }
}
