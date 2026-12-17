package com.example.be_web_qbank.chat.service;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.chat.dto.WsTicketDto;
import com.example.be_web_qbank.chat.exception.ChatException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Optional;

/**
 * One-use WebSocket ticket. It is short-lived, stored in Redis, and cannot extend the
 * verified ACCESS token's expiry; an established socket is closed at that same expiry.
 */
@Slf4j
@Service
public class WsTicketService {

    private static final int TICKET_BYTES = 32;

    /** Separate Redis namespaces prevent a ticket issued for one socket from opening another channel. */
    public enum Audience {
        CHAT("chat:ws-ticket:"),
        TWO_FA("2fa:ws-ticket:");

        private final String keyPrefix;

        Audience(String keyPrefix) { this.keyPrefix = keyPrefix; }
    }

    public record Ticket(AuthSessionStore.Identity identity, Instant accessExpiresAt) { }

    /** Atomically GET + DEL using Lua, compatible with Redis versions before 6.2. */
    private static final DefaultRedisScript<String> GET_AND_DELETE = new DefaultRedisScript<>(
            "local v = redis.call('GET', KEYS[1]) if v then redis.call('DEL', KEYS[1]) end return v",
            String.class);

    private final StringRedisTemplate redis;
    private final ChatProperties properties;
    private final ChatRateLimiter rateLimiter;
    private final SecureRandom random = new SecureRandom();

    public WsTicketService(StringRedisTemplate redis, ChatProperties properties, ChatRateLimiter rateLimiter) {
        this.redis = redis;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
    }

    public WsTicketDto issue(AuthSessionStore.Identity identity, Instant accessExpiresAt) {
        return issue(identity, accessExpiresAt, Audience.CHAT);
    }

    public WsTicketDto issue(AuthSessionStore.Identity identity, Instant accessExpiresAt, Audience audience) {
        if (identity == null || accessExpiresAt == null || !accessExpiresAt.isAfter(Instant.now()) || audience == null) {
            throw new ChatException(HttpStatus.UNAUTHORIZED, "ACCESS_TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn.");
        }
        String action = audience == Audience.CHAT ? "ticket" : "twofa-ticket";
        rateLimiter.check(action, identity.adminId(), properties.getRate().getTicketsPerMinute(), 60);

        byte[] bytes = new byte[TICKET_BYTES];
        random.nextBytes(bytes);
        String ticket = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        long remainingSeconds = Math.max(1L, Duration.between(Instant.now(), accessExpiresAt).toSeconds());
        int configuredTtl = Math.max(1, properties.getWs().getTicketTtlSeconds());
        int ttl = (int) Math.min(configuredTtl, remainingSeconds);
        String value = identity.adminId() + "|" + identity.client().name() + "|" + identity.sessionId()
                + "|" + accessExpiresAt.toEpochMilli();
        try {
            redis.opsForValue().set(audience.keyPrefix + ticket, value, Duration.ofSeconds(ttl));
        } catch (RuntimeException ignored) {
            // Never log the Redis command: it may contain the one-use ticket key.
            log.warn("Realtime WS ticket store unavailable while issuing a ticket");
            throw ChatException.unavailable("REALTIME_UNAVAILABLE", "Kênh thời gian thực tạm thời không dùng được.");
        }
        return new WsTicketDto(ticket, ttl);
    }

    /** Consume a chat ticket once; empty means malformed, replayed, expired, or not found. */
    public Optional<Ticket> consume(String ticket) {
        return consume(ticket, Audience.CHAT);
    }

    /** Consume an audience-bound ticket once; chat tickets cannot open the 2FA event channel, or vice versa. */
    public Optional<Ticket> consume(String ticket, Audience audience) {
        if (ticket == null || ticket.isBlank() || ticket.length() > 128 || audience == null) {
            return Optional.empty();
        }
        try {
            String value = redis.execute(GET_AND_DELETE, List.of(audience.keyPrefix + ticket));
            if (value == null) return Optional.empty();
            String[] parts = value.split("\\|", -1);
            if (parts.length != 4 || !parts[2].matches("[0-9a-fA-F-]{36}")) return Optional.empty();
            AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                    Long.parseLong(parts[0]), AuthSessionStore.Client.valueOf(parts[1]), parts[2]);
            Instant expiry = Instant.ofEpochMilli(Long.parseLong(parts[3]));
            if (!expiry.isAfter(Instant.now())) return Optional.empty();
            return Optional.of(new Ticket(identity, expiry));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        } catch (RuntimeException ignored) {
            // Never log the Redis command or key; the key contains the one-use ticket.
            log.warn("Realtime WS ticket store unavailable while consuming a ticket");
            throw ChatException.unavailable("REALTIME_UNAVAILABLE", "Kênh thời gian thực tạm thời không dùng được.");
        }
    }
}
