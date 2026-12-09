package com.example.be_web_qbank.security;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Kiểm tra các giá trị cấu hình bắt buộc không được để trống khi khởi động ứng dụng.
 * Nếu thiếu biến môi trường quan trọng, ứng dụng sẽ không khởi động (fail-fast)
 * thay vì chạy với mật khẩu trống hoặc token rỗng.
 */
@Component
public class StartupValidator {

    @Value("${spring.datasource.password:}")
    private String mariadbPassword;

    @Value("${spring.data.redis.password:}")
    private String redisPassword;

    @Value("${app.mobile.signature.enabled:false}")
    private boolean mobileSignatureEnabled;

    @Value("${app.mobile.signature.secret:}")
    private String mobileSignatureSecret;

    @Value("${app.mobile.signature.skew-seconds:120}")
    private int mobileSignatureSkewSeconds;

    @PostConstruct
    public void validateOnStartup() {
        if (mariadbPassword == null || mariadbPassword.isBlank()) {
            throw new IllegalStateException(
                    "MARIADB_PASSWORD (spring.datasource.password) phải được cấu hình rõ ràng. " +
                            "Không được để trống.");
        }
        if (redisPassword == null || redisPassword.isBlank()) {
            throw new IllegalStateException(
                    "REDIS_PASSWORD (spring.data.redis.password) phải được cấu hình rõ ràng. " +
                            "Không được để trống.");
        }
        if (mobileSignatureEnabled) {
            if (mobileSignatureSecret == null || mobileSignatureSecret.strip().length() < 32) {
                throw new IllegalStateException(
                        "app.mobile.signature.enabled=true nhưng MOBILE_SIGNING_SECRET thiếu hoặc ngắn hơn " +
                                "32 ký tự. Sinh khoá: openssl rand -hex 32");
            }
            if (mobileSignatureSkewSeconds <= 0 || mobileSignatureSkewSeconds > 900) {
                throw new IllegalStateException(
                        "app.mobile.signature.skew-seconds phải trong (0, 900] để cửa sổ chống replay " +
                                "không lớn hơn đời refresh token.");
            }
        }
    }
}
