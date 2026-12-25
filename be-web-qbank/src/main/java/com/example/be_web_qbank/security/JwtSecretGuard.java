package com.example.be_web_qbank.security;

import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

/** Fails startup when the configured JWT signing key matches the legacy key exposed in Git. */
@Component
public class JwtSecretGuard {

    private final AdminJwtTokenProvider tokenProvider;

    public JwtSecretGuard(AdminJwtTokenProvider tokenProvider) {
        this.tokenProvider = tokenProvider;
    }

    @PostConstruct
    public void validateOnStartup() {
        if (tokenProvider.usesCompromisedSecret()) {
            throw new IllegalStateException(
                    "JWT_SECRET đang trùng với khóa mẫu cũ từng lộ trong Git. Hãy tạo khóa mới bằng: openssl rand -base64 48");
        }
    }
}
