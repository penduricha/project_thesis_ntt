package com.example.be_web_qbank.security;

import com.example.be_web_qbank.security.jwt.JwtAuthenticationFilter;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

@Configuration
@EnableWebSecurity
// Bật @PreAuthorize: trước bản này không có chú thích nào được đọc nên mọi phương thức service
// coi như công khai với bất kỳ ai đã đăng nhập. Chi tiết quyền nằm ở controller/WebRoles.
@EnableMethodSecurity
public class SecurityConfig {

    // BẮT BUỘC phải set app.cors.allowed-origins rõ ràng; không cho phép mặc định localhost.
    @Value("${app.cors.allowed-origins}")
    private String allowedOriginsRaw;

    @Bean
    @Order(2)
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            AdminTokenService adminTokenService,
            AuthenticationRateLimiter authenticationRateLimiter,
            WebRefreshCookie webRefreshCookie) throws Exception {
        http
                .cors(Customizer.withDefaults())
                // Protected business APIs use explicit Bearer access tokens. The WEB refresh cookie is
                // confined to auth routes, SameSite=Strict, and guarded by WebCookieCsrfFilter's exact Origin check.
                // MOBILE remains Bearer-only and never reads the WEB cookie.
                .csrf(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                        // OPTIONS chỉ được phép trên các endpoint auth (không yêu cầu token) để trình duyệt
                        // có thể thực hiện CORS preflight trước khi gọi login/logout. Các đường dẫn khác
                        // phải qua xác thực trước khi OPTIONS được xử lý bởi CORS config.
                        .requestMatchers(HttpMethod.OPTIONS,
                                "/web/admin/auth/login",
                                "/web/admin/auth/login/totp",
                                "/web/admin/auth/logout",
                                "/web/admin/auth/login/auto/access-token",
                                "/web/admin/auth/login/auto/refresh-token",
                                "/mobile/admin/auth/login",
                                "/mobile/admin/auth/logout",
                                "/mobile/admin/auth/login/auto/access-token",
                                "/mobile/admin/auth/login/auto/refresh-token").permitAll()
                        .requestMatchers(HttpMethod.POST,
                                "/web/admin/auth/login",
                                "/web/admin/auth/login/totp",
                                "/web/admin/auth/logout",
                                "/web/admin/auth/login/auto/access-token",
                                "/web/admin/auth/login/auto/refresh-token",
                                "/mobile/admin/auth/login",
                                "/mobile/admin/auth/logout",
                                "/mobile/admin/auth/login/auto/access-token",
                                "/mobile/admin/auth/login/auto/refresh-token").permitAll()
                        // Health/liveness/readiness nội bộ (show-details: never; NGINX chặn /api/actuator ở biên).
                        .requestMatchers(HttpMethod.GET,
                                "/actuator/health",
                                "/actuator/health/liveness",
                                "/actuator/health/readiness").permitAll()
                        .requestMatchers("/actuator", "/actuator/**").hasRole("ADMIN")
                        // The 2FA socket authenticates its one-use WEB ticket in the handshake interceptor;
                        // this public liveness socket carries no account data and validates browser Origin.
                        .requestMatchers("/web/admin/2fa/events/ws", "/web/system/availability/ws").permitAll()
                        // Assignment administration is never exposed to lecturers.
                        .requestMatchers("/web/admin/subject-assignments", "/web/admin/subject-assignments/**")
                                .hasRole("ADMIN")
                        // AI worker node administration (Colab URLs/tokens) is never exposed to lecturers.
                        .requestMatchers("/web/admin/ai/nodes", "/web/admin/ai/nodes/**")
                                .hasRole("ADMIN")
                        // Temporary fail-closed barrier: subject scoping is WIP and has not been
                        // validated with Spring/JPA, Redis and MariaDB integration/concurrency tests.
                        // Do not enable lecturers until the full authorization audit passes.
                        .requestMatchers("/web/admin/questions", "/web/admin/questions/**",
                                "/web/admin/ai", "/web/admin/ai/**",
                                "/web/admin/catalog", "/web/admin/catalog/**",
                                "/web/admin/dashboard", "/web/admin/dashboard/**").hasRole("ADMIN")
                        .anyRequest().authenticated()
                )
                .exceptionHandling(handling -> handling.authenticationEntryPoint((request, response, ex) -> {
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.setContentType("application/json");
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    response.getWriter().write("{\"success\":false,\"message\":\"Unauthorized\",\"data\":null}");
                }))
                .addFilterBefore(new JwtAuthenticationFilter(adminTokenService),
                        UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new AuthRequestBodyLimitFilter(), JwtAuthenticationFilter.class)
                .addFilterAfter(new WebCookieCsrfFilter(webRefreshCookie, Set.copyOf(configuredOrigins())), AuthRequestBodyLimitFilter.class)
                .addFilterAfter(new QbankRequestLimitFilter(authenticationRateLimiter), JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = configuredOrigins();
        if (origins.isEmpty()) {
            throw new IllegalStateException(
                    "app.cors.allowed-origins phải được cấu hình rõ ràng (ít nhất một origin). " +
                    "Không được để trống hoặc mặc định localhost.");
        }
        // Treat configuration as exact origins, not Spring wildcard patterns.
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With", "Accept", "Origin", "X-Qbank-Session-Protocol", "Idempotency-Key"));
        config.setExposedHeaders(List.of("Authorization", "Retry-After"));
        config.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    private List<String> configuredOrigins() {
        return Arrays.stream(allowedOriginsRaw.split(","))
                .map(String::trim)
                .filter(origin -> !origin.isEmpty() && !origin.contains("*"))
                .toList();
    }
}
