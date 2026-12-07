package com.example.be_web_qbank.chat.service;

import com.example.be_web_qbank.chat.exception.ChatException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.util.List;

/** Shared, atomic per-admin limit. All protected chat actions fail closed on Redis failure. */
@Slf4j
@Component
public class ChatRateLimiter {
    private static final DefaultRedisScript<Long> RESERVE = new DefaultRedisScript<>(
            "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[2]) end " +
            "if n>tonumber(ARGV[1]) then local ttl=redis.call('TTL',KEYS[1]); " +
            "if ttl<1 then redis.call('EXPIRE',KEYS[1],ARGV[2]); ttl=tonumber(ARGV[2]) end return ttl end return 0", Long.class);
    private final StringRedisTemplate redis;

    public ChatRateLimiter(StringRedisTemplate redis) { this.redis = redis; }

    public void check(String action, Long adminId, int limit, int windowSeconds) {
        if (adminId == null || limit < 1 || windowSeconds < 1) {
            throw ChatException.unavailable("RATE_LIMIT_UNAVAILABLE", "Chat tạm thời không dùng được.");
        }
        final Long ttl;
        try {
            ttl = redis.execute(RESERVE, List.of("chat:rate:" + action + ":" + adminId),
                    String.valueOf(limit), String.valueOf(windowSeconds));
            if (ttl == null || ttl < 0) throw new IllegalStateException("No rate limit result");
        } catch (RuntimeException e) {
            // Do not log exception text, keys, credentials or user-controlled data.
            log.warn("Chat rate limiter unavailable");
            throw ChatException.unavailable("RATE_LIMIT_UNAVAILABLE", "Chat tạm thời không dùng được.");
        }
        if (ttl > 0) {
            throw ChatException.tooManyRequests("Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây.", ttl);
        }
    }
}
