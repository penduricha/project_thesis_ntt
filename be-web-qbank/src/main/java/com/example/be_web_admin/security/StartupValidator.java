package com.example.be_web_admin.security;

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
    }
}
