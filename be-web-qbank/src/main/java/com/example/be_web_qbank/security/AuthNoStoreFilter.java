package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.regex.Pattern;

/** Prevent browser, proxy, and shared-cache storage of credentials, tokens, or one-use chat tickets. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public final class AuthNoStoreFilter extends OncePerRequestFilter {
    private static final Pattern SENSITIVE_PATH = Pattern.compile(
            ".*/(?:(?:web|mobile)/admin/(?:auth|2fa)(?:/.*)?|mobile/chat(?:/.*)?)");

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !SENSITIVE_PATH.matcher(request.getRequestURI()).matches();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        response.setHeader("Pragma", "no-cache");
        response.setHeader("Expires", "0");
        chain.doFilter(request, response);
    }
}
