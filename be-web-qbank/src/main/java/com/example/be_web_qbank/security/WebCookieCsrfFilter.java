package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/**
 * Origin check for state-changing WEB auth requests that use the automatically sent refresh cookie.
 * SameSite=Strict is defense in depth, not a substitute for checking the exact configured browser origin.
 */
public final class WebCookieCsrfFilter extends OncePerRequestFilter {
    private static final String COOKIE_PROTOCOL = WebRefreshCookie.COOKIE_PROTOCOL;
    private final WebRefreshCookie refreshCookie;
    private final Set<String> allowedOrigins;

    public WebCookieCsrfFilter(WebRefreshCookie refreshCookie, Set<String> allowedOrigins) {
        this.refreshCookie = refreshCookie;
        this.allowedOrigins = Set.copyOf(allowedOrigins);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        if (path == null || !path.startsWith("/web/admin/auth/")) return true;
        String method = request.getMethod();
        if ("GET".equals(method) || "HEAD".equals(method) || "OPTIONS".equals(method) || "TRACE".equals(method)) {
            return true;
        }
        return false;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        boolean cookieAuth = refreshCookie.hasCookie(request)
                || COOKIE_PROTOCOL.equals(request.getHeader(WebRefreshCookie.PROTOCOL_HEADER));
        if (!cookieAuth) {
            chain.doFilter(request, response);
            return;
        }

        String origin = request.getHeader("Origin");
        if (origin == null || !allowedOrigins.contains(origin)) {
            response.setStatus(HttpStatus.FORBIDDEN.value());
            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setHeader("Cache-Control", "no-store");
            response.getWriter().write(
                    "{\"success\":false,\"code\":\"WEB_AUTH_ORIGIN_REJECTED\",\"message\":\"Request origin is not allowed.\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}
