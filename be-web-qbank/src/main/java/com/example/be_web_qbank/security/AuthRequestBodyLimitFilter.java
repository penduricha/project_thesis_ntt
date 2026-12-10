package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.regex.Pattern;

/** Bounds auth JSON before Jackson deserialization, including requests without Content-Length. */
public final class AuthRequestBodyLimitFilter extends OncePerRequestFilter {
    static final int MAX_BODY_BYTES = 8 * 1024;
    private static final Pattern AUTH_PATH = Pattern.compile("^/(?:web|mobile)/admin/auth(?:/.*)?$");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!"POST".equalsIgnoreCase(request.getMethod())
                || !AUTH_PATH.matcher(request.getServletPath()).matches()) {
            chain.doFilter(request, response);
            return;
        }

        if (request.getContentLengthLong() > MAX_BODY_BYTES) {
            tooLarge(response);
            return;
        }
        byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
        if (body.length > MAX_BODY_BYTES) {
            tooLarge(response);
            return;
        }
        chain.doFilter(new BufferedAuthRequest(request, body), response);
    }

    private static void tooLarge(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-store");
        response.getWriter().write("{\"success\":false,\"code\":\"AUTH_BODY_TOO_LARGE\",\"message\":\"Authentication request is too large.\"}");
    }
}
