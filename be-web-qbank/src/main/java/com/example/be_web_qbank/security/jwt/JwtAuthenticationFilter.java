package com.example.be_web_qbank.security.jwt;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Authenticates access tokens for the web/mobile REST APIs. Token, session, current account status,
 * and current role are resolved through AdminTokenService; the account row is read once per valid
 * request so account locks and role changes still take effect immediately without a duplicate query.
 * Not a component: SecurityConfig installs this filter only in the intended servlet chain.
 */
@Slf4j
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER = "Bearer ";

    private final AdminTokenService adminTokenService;

    public JwtAuthenticationFilter(AdminTokenService adminTokenService) {
        this.adminTokenService = adminTokenService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() == null) {
            String header = request.getHeader(HttpHeaders.AUTHORIZATION);
            if (header != null && header.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
                String token = header.substring(BEARER.length()).trim();
                String path = request.getServletPath();
                AuthSessionStore.Client expectedClient = path.startsWith("/web/")
                        ? AuthSessionStore.Client.WEB
                        : path.startsWith("/mobile/") ? AuthSessionStore.Client.MOBILE : null;
                if (expectedClient != null) {
                    try {
                        var validated = adminTokenService.authenticateAccessToken(token, expectedClient);
                        if (validated.isPresent() && validated.get().identity().adminId() != null
                                && validated.get().role() != null) {
                            var account = validated.get();
                            UsernamePasswordAuthenticationToken authentication =
                                    new UsernamePasswordAuthenticationToken(
                                            account.identity().adminId(), null,
                                            List.of(new SimpleGrantedAuthority("ROLE_" + account.role().name())));
                            // WebSocket ticket controllers rely on the validated session identity in details.
                            authentication.setDetails(account.identity());
                            SecurityContextHolder.getContext().setAuthentication(authentication);
                        }
                    } catch (Exception e) {
                        log.warn("Không kiểm tra được trạng thái xác thực: {}", e.getMessage());
                        response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
                        response.setContentType("application/json");
                        response.setCharacterEncoding("UTF-8");
                        response.getWriter().write("{\"success\":false,\"code\":\"AUTH_UNAVAILABLE\",\"message\":\"Authentication temporarily unavailable\"}");
                        return;
                    }
                }
            }
        }

        filterChain.doFilter(request, response);
    }
}
