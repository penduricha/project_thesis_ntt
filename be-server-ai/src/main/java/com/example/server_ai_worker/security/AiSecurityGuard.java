package com.example.server_ai_worker.security;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import com.example.server_ai_worker.config.AiProperties;
import jakarta.annotation.PostConstruct;

/**
 * Fail-closed startup validator cho {@code be-server-ai}:
 * - Bắt buộc {@code AI_INTERNAL_TOKEN} (>= 16 ký tự) ở mọi môi trường.
 * - Bắt buộc {@code MARIADB_PASSWORD} và {@code REDIS_PASSWORD} khác rỗng ngoài các profile dev/test/local
 *   (tương đương {@code StartupValidator} bên {@code be-web-qbank}).
 */
@Component
public class AiSecurityGuard {
    private static final Logger log = LoggerFactory.getLogger(AiSecurityGuard.class);
    private static final Set<String> DEV_PROFILES = Set.of("dev", "test", "local");
    private final AiProperties props;
    private final Environment environment;

    public AiSecurityGuard(AiProperties props, Environment environment) {
        this.props = props;
        this.environment = environment;
    }

    @PostConstruct
    public void validateOnStartup() {
        String raw = props.getSecurity().getInternalToken();
        String token = raw == null ? "" : raw.trim();
        if (!token.isEmpty() && token.length() < 16) {
            throw new IllegalStateException("AI_INTERNAL_TOKEN phải dài ít nhất 16 ký tự.");
        }
        if (token.isEmpty()) {
            throw new IllegalStateException("Phải cấu hình AI_INTERNAL_TOKEN cho be-server-ai ở TẤT CẢ môi trường, bao gồm dev/test/local.");
        }
        if (!isDevOrTestProfile()) {
            requireNonBlankProperty("spring.datasource.password", "MARIADB_PASSWORD");
            requireNonBlankProperty("spring.data.redis.password", "REDIS_PASSWORD");
        }
        if (props.getSecurity().getJwtSecret() != null && !props.getSecurity().getJwtSecret().isBlank()) {
            log.warn("JWT người dùng không còn được worker chấp nhận; chỉ dùng kết nối server-to-server.");
        }
    }

    private boolean isDevOrTestProfile() {
        if (environment == null) {
            return false;
        }
        return Arrays.stream(environment.getActiveProfiles())
                .filter(p -> p != null && !p.isBlank())
                .map(p -> p.trim().toLowerCase(Locale.ROOT))
                .anyMatch(DEV_PROFILES::contains);
    }

    private void requireNonBlankProperty(String key, String envHint) {
        String value = environment == null ? null : environment.getProperty(key);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(
                    envHint + " (" + key + ") phải được cấu hình rõ ràng cho be-server-ai. Không được để trống.");
        }
    }
}
