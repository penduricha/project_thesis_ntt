package com.example.server_ai_worker.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import com.example.server_ai_worker.config.AiProperties;
import jakarta.annotation.PostConstruct;

import java.nio.charset.StandardCharsets;

/**
 * Fail-closed startup validator cho {@code be-server-ai}:
 * - Bắt buộc {@code AI_INTERNAL_TOKEN} (>= 32 byte UTF-8) ở mọi môi trường.
 * - Bắt buộc username/password tường minh cho MariaDB và Redis ở mọi profile.
 */
@Component
public class AiSecurityGuard {
    private static final Logger log = LoggerFactory.getLogger(AiSecurityGuard.class);
    private static final int MIN_INTERNAL_TOKEN_BYTES = 32;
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
        if (token.isEmpty()) {
            throw new IllegalStateException("Phải cấu hình AI_INTERNAL_TOKEN cho be-server-ai ở TẤT CẢ môi trường, bao gồm dev/test/local.");
        }
        if (token.getBytes(StandardCharsets.UTF_8).length < MIN_INTERNAL_TOKEN_BYTES) {
            throw new IllegalStateException("AI_INTERNAL_TOKEN phải có ít nhất 32 byte UTF-8; dùng secret ngẫu nhiên tạo bằng openssl rand -hex 32.");
        }
        requireNonBlankProperty("spring.datasource.username", "MARIADB_USERNAME");
        requireNonBlankProperty("spring.datasource.password", "MARIADB_PASSWORD");
        requireNonBlankProperty("spring.data.redis.username", "REDIS_USERNAME");
        requireNonBlankProperty("spring.data.redis.password", "REDIS_PASSWORD");
        if (props.getSecurity().getJwtSecret() != null && !props.getSecurity().getJwtSecret().isBlank()) {
            log.warn("JWT người dùng không còn được worker chấp nhận; chỉ dùng kết nối server-to-server.");
        }
    }

    private void requireNonBlankProperty(String key, String envHint) {
        String value = environment == null ? null : environment.getProperty(key);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(
                    envHint + " (" + key + ") phải được cấu hình rõ ràng cho be-server-ai. Không được để trống.");
        }
    }
}
