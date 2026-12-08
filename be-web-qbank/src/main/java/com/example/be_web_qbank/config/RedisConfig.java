package com.example.be_web_qbank.config;

import org.springframework.context.annotation.Configuration;

/**
 * Cấu hình Redis tập trung.
 *
 * <p>{@code @EnableRedisRepositories} (kèm {@code basePackages} tường minh và
 * {@code enableKeyspaceEvents = ON_STARTUP}) được khai báo DUY NHẤT tại
 * {@link com.example.be_web_qbank.BeWebQBankApplication} để tránh quét trùng package
 * và không kéo repository Redis vào các test slice {@code @WebMvcTest}.</p>
 */
@Configuration
public class RedisConfig {
}
