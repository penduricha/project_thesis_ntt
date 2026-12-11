package com.example.be_web_qbank.security.jwt.user;

import com.example.be_web_qbank.security.AuthSessionStore;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import lombok.Getter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;

@Slf4j
@Component
public class AdminJwtTokenProvider {

    private static final int MIN_SECRET_BYTES = 32;

    // Thời gian hết hạn Access Token: 5 phút = 300,000 ms (khớp AdminAccessToken timeToLive = 300s)
    private static final long ACCESS_TOKEN_EXPIRATION = 5 * 60 * 1000L;

    // Refresh token and server-side session reservation are both limited to 7 days.
    private static final long REFRESH_TOKEN_EXPIRATION = 7L * 24 * 60 * 60 * 1000L;

    private final SecretKey signingKey;
    @Getter
    private final String configuredSecret;

    public AdminJwtTokenProvider(
            @Value("${app.jwt.secret}") String configuredSecret) {
        this.configuredSecret = configuredSecret == null ? "" : configuredSecret.trim();
        if (this.configuredSecret.isEmpty()) {
            throw new IllegalStateException(
                    "JWT_SECRET (app.jwt.secret) phải được cấu hình rõ ràng trong mọi môi trường. " +
                    "Không được để trống hoặc sử dụng khóa tạm.");
        }
        byte[] keyBytes = this.configuredSecret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "JWT_SECRET phải dài ít nhất " + MIN_SECRET_BYTES + " byte (256-bit cho HS256).");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    private SecretKey getSigningKey() {
        return signingKey;
    }

    /**
     * 1. Tạo Access Token (Thời hạn 5 phút)
     */
    public String generateAccessToken(Long adminId) { return generateAccessToken(adminId, null); }

    public String generateAccessToken(Long adminId, AuthSessionStore.Identity identity) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + ACCESS_TOKEN_EXPIRATION);

        var builder = Jwts.builder()
                // jti: iat/exp chỉ chính xác đến GIÂY, nên hai lần cấp token cho cùng admin trong cùng một giây
                // sẽ ra chuỗi y hệt nếu không có jti.
                .id(java.util.UUID.randomUUID().toString())
                .subject(String.valueOf(adminId))
                .issuedAt(now)
                .expiration(expiryDate)
                .claim("token_type", "ACCESS");
        if (identity != null) builder.claim("session_id", identity.sessionId()).claim("client", identity.client().name());
        return builder.signWith(getSigningKey()).compact();
    }

    /**
     * 2. Tạo Refresh Token (thời hạn 7 ngày)
     */
    public String generateRefreshToken(Long adminId) { return generateRefreshToken(adminId, null); }

    public String generateRefreshToken(Long adminId, AuthSessionStore.Identity identity) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + REFRESH_TOKEN_EXPIRATION);

        var builder = Jwts.builder()
                .id(java.util.UUID.randomUUID().toString())
                .subject(String.valueOf(adminId))
                .issuedAt(now)
                .expiration(expiryDate)
                .claim("token_type", "REFRESH");
        if (identity != null) builder.claim("session_id", identity.sessionId()).claim("client", identity.client().name());
        return builder.signWith(getSigningKey()).compact();
    }

    /**
     * 3. Giải mã và Lấy adminId từ Token
     */
    public Long getAdminIdFromToken(String token) {
        Claims claims = Jwts.parser()
                .verifyWith(getSigningKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();

        return Long.parseLong(claims.getSubject());
    }

    /**
     * 4. Verify/Xác thực Token (chữ ký, hạn dùng và token_type hợp lệ).
     */
    public boolean validateToken(String token) {
        return parseAdminIdWithType(token, null) != null;
    }

    public boolean validateAccessToken(String token) {
        return parseAccessTokenAdminId(token) != null;
    }

    public boolean validateRefreshToken(String token) {
        return parseRefreshTokenAdminId(token) != null;
    }

    /**
     * 5. Xác thực ACCESS token bằng chữ ký + hạn + token_type == "ACCESS", trả adminId hoặc null.
     */
    public Long parseAccessTokenAdminId(String token) {
        return parseAdminIdWithType(token, "ACCESS");
    }

    /**
     * 6. Xác thực REFRESH token bằng chữ ký + hạn + token_type == "REFRESH", trả adminId hoặc null.
     */
    public Long parseRefreshTokenAdminId(String token) {
        return parseAdminIdWithType(token, "REFRESH");
    }

    /** Return the verified ACCESS-token expiry; a missing, expired, or wrong-type token is rejected. */
    public Instant accessTokenExpiresAt(String token) {
        if (token == null || token.isBlank()) return null;
        try {
            Claims claims = Jwts.parser().verifyWith(getSigningKey()).build().parseSignedClaims(token).getPayload();
            if (!"ACCESS".equals(claims.get("token_type", String.class)) || claims.getExpiration() == null) return null;
            return claims.getExpiration().toInstant();
        } catch (JwtException | IllegalArgumentException | NullPointerException e) {
            return null;
        }
    }

    /** Session claims are mandatory for live tokens. Legacy tokens must log in again. */
    public AuthSessionStore.Identity parseIdentity(String token, String expectedType) {
        if (token == null || token.isBlank()) return null;
        try {
            Claims claims = Jwts.parser().verifyWith(getSigningKey()).build().parseSignedClaims(token).getPayload();
            if (!expectedType.equals(claims.get("token_type", String.class))) return null;
            String sessionId = claims.get("session_id", String.class);
            String client = claims.get("client", String.class);
            if (sessionId == null || !sessionId.matches("[0-9a-fA-F-]{36}") || client == null) return null;
            return new AuthSessionStore.Identity(Long.parseLong(claims.getSubject()),
                    AuthSessionStore.Client.valueOf(client), sessionId);
        } catch (JwtException | IllegalArgumentException | NullPointerException e) { return null; }
    }

    private Long parseAdminIdWithType(String token, String expectedType) {
        if (token == null || token.isBlank()) {
            return null;
        }
        try {
            Claims claims = Jwts.parser()
                    .verifyWith(getSigningKey())
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
            String tokenType = claims.get("token_type", String.class);
            if (expectedType != null) {
                if (!expectedType.equals(tokenType)) {
                    return null;
                }
            } else if (!"ACCESS".equals(tokenType) && !"REFRESH".equals(tokenType)) {
                return null;
            }
            return Long.parseLong(claims.getSubject());
        } catch (ExpiredJwtException e) {
            log.debug("JWT token expired.");
        } catch (JwtException | IllegalArgumentException e) {
            log.debug("JWT token invalid.");
        }
        return null;
    }
}
