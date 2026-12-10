package com.example.server_ai_worker.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import com.example.server_ai_worker.config.AiProperties;
import jakarta.annotation.PostConstruct;

/** Fail closed: only server-to-server authentication is supported by this worker. */
@Component
public class AiSecurityGuard {
    private static final Logger log = LoggerFactory.getLogger(AiSecurityGuard.class);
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
            throw new IllegalStateException("Phải cấu hình AI_INTERNAL_TOKEN cho server-ai-worker ở TẤT CẢ môi trường, bao gồm dev/test/local.");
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
            throw new IllegalStateException(envHint + " (" + key + ") must be explicitly configured for server-ai-worker.");
        }
    }
}
