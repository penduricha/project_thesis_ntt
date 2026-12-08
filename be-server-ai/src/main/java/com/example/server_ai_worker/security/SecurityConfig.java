package com.example.server_ai_worker.security;

import java.nio.charset.StandardCharsets;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import com.example.server_ai_worker.config.AiProperties;

import jakarta.servlet.http.HttpServletResponse;

/**
 * Bảo mật fail-closed cho be-server-ai (dịch vụ nội bộ server-to-server cho be-web-qbank):
 * - Không phục vụ trang demo tĩnh (phần demo độc lập nằm ở module server-ai-worker).
 * - Mọi endpoint đều yêu cầu X-Internal-Token; không chấp nhận JWT người dùng.
 * - CORS chỉ chấp nhận các origin được khai báo tường minh trong ai.security.cors-allowed-origins.
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   AiProperties props) throws Exception {
        // CSRF bị tắt vì API stateless dùng header X-Internal-Token (server-to-server),
        // không dùng cookie/session. Nếu sau này thêm endpoint dùng cookie, phải bật lại CSRF.
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        // Chỉ mở health/liveness/readiness tối giản (show-details: never) cho Docker healthcheck nội bộ.
                        // /actuator/info, /actuator/metrics và toàn bộ /web/ai/** vẫn bắt buộc X-Internal-Token.
                        .requestMatchers(HttpMethod.GET,
                                "/actuator/health",
                                "/actuator/health/liveness",
                                "/actuator/health/readiness").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(handling -> handling.authenticationEntryPoint((request, response, ex) -> {
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.setContentType("application/json");
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    response.getWriter().write("{\"message\":\"Unauthorized\"}");
                }))
                .addFilterBefore(new AiAuthFilter(props), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(AiProperties props) {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = props.getSecurity().getCorsAllowedOrigins().stream()
                .map(String::trim)
                .filter(s -> !s.isEmpty() && !"*".equals(s))
                .toList();
        config.setAllowedOriginPatterns(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"));
        config.setAllowedHeaders(List.of(
                "Authorization", "Content-Type", "X-Internal-Token", "X-Requested-With", "Accept", "Origin"));
        config.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }
}
