package com.example.be_web_admin.security;

import com.example.be_web_admin.repository.jpa.AdminRepository;
import com.example.be_web_admin.security.jwt.JwtAuthenticationFilter;
import com.example.be_web_admin.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_admin.service.redis.AdminTokenService;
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

@Configuration
@EnableWebSecurity
// Bật @PreAuthorize: trước bản này không có chú thích nào được đọc nên mọi phương thức service
// coi như công khai với bất kỳ ai đã đăng nhập. Chi tiết quyền nằm ở controller/WebRoles.
@EnableMethodSecurity
public class SecurityConfig {

    @Value("${app.cors.allowed-origins:http://localhost:5173,http://127.0.0.1:5173}")
    private String allowedOriginsRaw;

    @Bean
    @Order(2)
    public SecurityFilterChain filterChain(
            HttpSecurity http,
            AdminJwtTokenProvider tokenProvider,
            AdminTokenService adminTokenService,
            AdminRepository adminRepository,
            AuthenticationRateLimiter authenticationRateLimiter) throws Exception {
        http
                .cors(Customizer.withDefaults())
                .csrf(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(HttpMethod.POST,
                                "/web/admin/auth/login",
                                "/web/admin/auth/login/totp",
                                "/web/admin/auth/logout",
                                "/mobile/admin/auth/login",
                                "/mobile/admin/auth/logout").permitAll()
                        .requestMatchers(HttpMethod.GET,
                                "/web/admin/auth/login/auto/access-token",
                                "/web/admin/auth/login/auto/refresh-token",
                                "/mobile/admin/auth/login/auto/access-token",
                                "/mobile/admin/auth/login/auto/refresh-token").permitAll()
                        // Assignment administration is never exposed to lecturers.
                        .requestMatchers("/web/admin/subject-assignments", "/web/admin/subject-assignments/**")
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
                .addFilterBefore(new JwtAuthenticationFilter(tokenProvider, adminTokenService, adminRepository),
                        UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new QbankRequestLimitFilter(authenticationRateLimiter), JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = Arrays.stream(allowedOriginsRaw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !s.contains("*"))
                .toList();
        // Treat configuration as exact origins, not Spring wildcard patterns.
        // Invalid/empty configuration must not silently enable localhost.
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-Requested-With", "Accept", "Origin", "X-Qbank-Session-Protocol"));
        config.setExposedHeaders(List.of("Authorization", "Retry-After"));
        config.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
