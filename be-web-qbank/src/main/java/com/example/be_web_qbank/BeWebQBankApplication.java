package com.example.be_web_qbank;

import java.nio.file.Files;
import java.nio.file.Path;

import io.github.cdimascio.dotenv.Dotenv;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.data.redis.core.RedisKeyValueAdapter;
import org.springframework.data.redis.repository.configuration.EnableRedisRepositories;

// This application authenticates through its own JWT/Redis filters, not Boot's default
// in-memory user. Keep security auto-configuration enabled; exclude only that user service.
// spring-boot-starter-data-rest đã được gỡ bỏ khỏi build.gradle.kts.
@SpringBootApplication(exclude = {
        UserDetailsServiceAutoConfiguration.class
})
@EnableJpaRepositories(basePackages = {
        "com.example.be_web_qbank.repository.jpa",
        "com.example.be_web_qbank.chat.repository"
})
@EnableRedisRepositories(
        basePackages = "com.example.be_web_qbank.repository.redis",
        enableKeyspaceEvents = RedisKeyValueAdapter.EnableKeyspaceEvents.ON_STARTUP
)
@EntityScan(basePackages = {
        "com.example.be_web_qbank.model.jpa",
        "com.example.be_web_qbank.chat.model"
})
public class BeWebQBankApplication {

    public static void main(String[] args) throws RuntimeException {
        String envDir = Files.isRegularFile(Path.of(".env"))
                ? "./"
                : Files.isRegularFile(Path.of("be-web-qbank/.env"))
                        ? "be-web-qbank"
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
        SpringApplication.run(BeWebQBankApplication.class, args);
    }
}
