package com.example.be_web_qbank.chat.security;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Authenticates MOBILE access tokens for the chat REST chain. The token service returns current account
 * state and session identity from the same validation pass; an account lock is still checked in the DB
 * on every valid request, with no second account lookup in this filter.
 */
@Slf4j
public class ChatJwtFilter extends OncePerRequestFilter {

    private static final String BEARER = "Bearer ";

    private final AdminTokenService adminTokenService;

    public ChatJwtFilter(AdminTokenService adminTokenService) {
        this.adminTokenService = adminTokenService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
            String token = header.substring(BEARER.length()).trim();
            try {
                var validated = adminTokenService.authenticateAccessToken(token, AuthSessionStore.Client.MOBILE);
                if (validated.isPresent()) {
                    var identity = validated.get().identity();
                    UsernamePasswordAuthenticationToken authentication =
                            new UsernamePasswordAuthenticationToken(
                                    identity.adminId(), null, AuthorityUtils.NO_AUTHORITIES);
                    authentication.setDetails(identity);
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            } catch (Exception e) {
                log.warn("Chat: không kiểm tra được trạng thái xác thực: {}", e.getMessage());
                response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
                response.setContentType("application/json");
                response.setCharacterEncoding("UTF-8");
                response.getWriter().write("{\"code\":\"AUTH_UNAVAILABLE\",\"message\":\"Authentication temporarily unavailable\"}");
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
