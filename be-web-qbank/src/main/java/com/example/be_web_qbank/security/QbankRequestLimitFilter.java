package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;

/** Rate limits selected expensive QBank requests after JWT validation and before MVC body parsing. */
public final class QbankRequestLimitFilter extends OncePerRequestFilter {
    static final int MAX_IMPORT_BYTES = 16 * 1024 * 1024;
    private static final Pattern AI_CHECK = Pattern.compile("^/web/admin/questions/[0-9]+/ai-check$");
    // Per JVM, not a distributed concurrency limit. No expiring lease can release a live import.
    private final Semaphore imports = new Semaphore(2);
    private final AuthenticationRateLimiter limiter;

    public QbankRequestLimitFilter(AuthenticationRateLimiter limiter) { this.limiter = limiter; }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || !(auth.getPrincipal() instanceof Long adminId)) {
            chain.doFilter(request, response);
            return;
        }
        String path = request.getServletPath();
        String method = request.getMethod();
        boolean isImport = "POST".equals(method) && "/web/admin/questions/import".equals(path);
        String action;
        int limit;
        if (isImport) { action = "import"; limit = 5; }
        else if ("POST".equals(method) && AI_CHECK.matcher(path).matches()) { action = "ai-check"; limit = 20; }
        else if ("GET".equals(method) && "/web/admin/questions".equals(path)) { action = "search"; limit = 120; }
        else if (("POST".equals(method) || "PUT".equals(method) || "DELETE".equals(method) || "PATCH".equals(method))
                && ("/web/admin/questions".equals(path) || path.startsWith("/web/admin/questions/"))) {
            action = "write"; limit = 60;
        } else { chain.doFilter(request, response); return; }

        final long retry;
        try {
            retry = limiter.reserve("qbank-" + action, adminId, limit, Duration.ofMinutes(1));
        } catch (ResponseStatusException ex) {
            error(response, 503, "RATE_LIMIT_UNAVAILABLE", 0);
            return;
        }
        if (retry > 0) { error(response, 429, "RATE_LIMITED", retry); return; }
        if (isImport && !imports.tryAcquire()) { error(response, 429, "IMPORT_BUSY", 5); return; }
        try {
            if (!isImport) {
                chain.doFilter(request, response);
                return;
            }
            // Reject known oversized bodies immediately and cap streaming/chunked input too.
            // The local semaphore is held while buffering, limiting heap use per JVM.
            if (request.getContentLengthLong() > MAX_IMPORT_BYTES) {
                error(response, 413, "IMPORT_BODY_TOO_LARGE", 0);
                return;
            }
            byte[] body = request.getInputStream().readNBytes(MAX_IMPORT_BYTES + 1);
            if (body.length > MAX_IMPORT_BYTES) {
                error(response, 413, "IMPORT_BODY_TOO_LARGE", 0);
                return;
            }
            chain.doFilter(new BufferedImportRequest(request, body), response);
        } finally { if (isImport) imports.release(); }
    }

    private static void error(HttpServletResponse response, int status, String code, long retry) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-store");
        if (retry > 0) response.setHeader("Retry-After", String.valueOf(retry));
        String message = status == 413 ? "Import body exceeds the allowed size." :
                "Request temporarily unavailable; please retry later.";
        response.getWriter().write("{\"success\":false,\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
    }
}
