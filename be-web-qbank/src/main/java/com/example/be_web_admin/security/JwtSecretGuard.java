package com.example.be_web_admin.security;

import com.example.be_web_admin.security.jwt.user.AdminJwtTokenProvider;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Ngăn ứng dụng khởi động với JWT_SECRET rỗng, quá yếu (<32 byte) hoặc trùng khóa từng bị lộ trong Git.
 * AdminJwtTokenProvider đã ném IllegalStateException nếu secret trống; guardian này chỉ kiểm tra khóa bị lộ.
 */
@Component
public class JwtSecretGuard {

    private static final String COMPROMISED_SECRET_SHA256 =
            "31cc11ae9a450003200e1d2fba434159c65c7ce6b147a65353c06c080dc25a6e";

    private final AdminJwtTokenProvider tokenProvider;

    public JwtSecretGuard(AdminJwtTokenProvider tokenProvider) {
        this.tokenProvider = tokenProvider;
    }

    @PostConstruct
    public void validateOnStartup() {
        String secret = tokenProvider.getConfiguredSecret();
        if (!secret.isBlank() && sha256Hex(secret).equalsIgnoreCase(COMPROMISED_SECRET_SHA256)) {
            throw new IllegalStateException(
                    "JWT_SECRET đang trùng với khóa mẫu cũ từng lộ trong Git. Hãy tạo khóa mới bằng: openssl rand -base64 48");
        }
    }

    private static String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
