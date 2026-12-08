package com.example.server_ai_worker;

import java.nio.file.Files;
import java.nio.file.Path;

import io.github.cdimascio.dotenv.Dotenv;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

/**
 * Điểm khởi động be-server-ai (Server 2 — AI Worker tích hợp MariaDB + Redis cho qbank-console).
 * Đọc file .env ở thư mục chạy vào thuộc tính hệ thống để application.yml dùng được
 * ${IP_ADDRESS}, ${REDIS_PORT}, ${MARIADB_DBS}...
 *
 * <p>Redis cache/state dùng StringRedisTemplate trực tiếp (tránh tạo Set keyspace thừa từ @RedisHash).
 * Phần demo đánh giá độc lập nằm ở module {@code server-ai-worker}.</p>
 */
@SpringBootApplication
@EnableJpaRepositories(basePackages = {
        "com.example.server_ai_worker.repository.jpa"
})
@EntityScan(basePackages = {
        "com.example.server_ai_worker.model.jpa"
})
public class ServerAiWorkerApplication {
    public static void main(String[] args) {
        String envDir = Files.isRegularFile(Path.of(".env"))
                ? "./"
                : Files.isRegularFile(Path.of("be-server-ai/.env"))
                        ? "be-server-ai"
                        : "./";
        Dotenv dotenv = Dotenv.configure()
                .directory(envDir)
                .ignoreIfMissing()
                .load();
        dotenv.entries(Dotenv.Filter.DECLARED_IN_ENV_FILE).forEach(entry -> {
            String key = entry.getKey();
            String val = entry.getValue();
            if (System.getProperty(key) == null && System.getenv(key) == null) {
                System.setProperty(key, val);
            }
        });
        SpringApplication.run(ServerAiWorkerApplication.class, args);
    }
}
