package com.example.be_web_qbank.security.jwt.user;

import com.example.be_web_qbank.security.AuthSessionStore;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;

@Slf4j
@Component
public class AdminJwtTokenProvider {

    private static final int MIN_SECRET_BYTES = 32;

    // Thời gian hết hạn Access Token: 5 phút = 300,000 ms (khớp AdminAccessToken timeToLive = 300s)
    private static final long ACCESS_TOKEN_EXPIRATION = 5 * 60 * 1000L;

    // Refresh token and server-side session reservation are both limited to 7 days.
    private static final long REFRESH_TOKEN_EXPIRATION = 7L * 24 * 60 * 60 * 1000L;

    private static final String COMPROMISED_SECRET_SHA256 =
            "31cc11ae9a450003200e1d2fba434159c65c7ce6b147a65353c06c080dc25a6e";
    private static final String REPLAY_ENCRYPTION_KDF_CONTEXT =
            "be-web-qbank:refresh-replay:aes-256-gcm:v1";
    private static final byte[] REPLAY_ENCRYPTION_AAD =
            "be-web-qbank:refresh-replay:v1".getBytes(StandardCharsets.UTF_8);
    private static final int REPLAY_NONCE_BYTES = 12;
    private static final int REPLAY_TAG_BITS = 128;
    private static final int MAX_REPLAY_PAYLOAD_BYTES = 16 * 1024;

    private final SecretKey signingKey;
    /** Purpose-derived key: never expose this or the JWT signing secret through a bean getter. */
    private final SecretKey replayEncryptionKey;
    private final boolean compromisedSecret;
    private final SecureRandom secureRandom = new SecureRandom();

    public AdminJwtTokenProvider(
            @Value("${app.jwt.secret}") String configuredSecret) {
        String normalizedSecret = configuredSecret == null ? "" : configuredSecret.trim();
        if (normalizedSecret.isEmpty()) {
            throw new IllegalStateException(
                    "JWT_SECRET (app.jwt.secret) phải được cấu hình rõ ràng trong mọi môi trường. " +
                    "Không được để trống hoặc sử dụng khóa tạm.");
        }
        byte[] keyBytes = normalizedSecret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < MIN_SECRET_BYTES) {
            Arrays.fill(keyBytes, (byte) 0);
            throw new IllegalStateException(
                    "JWT_SECRET phải dài ít nhất " + MIN_SECRET_BYTES + " byte (256-bit cho HS256).");
        }
        try {
            this.compromisedSecret = isCompromisedSecret(keyBytes);
            this.signingKey = Keys.hmacShaKeyFor(keyBytes);
            byte[] replayKeyBytes = deriveReplayEncryptionKey(keyBytes);
            try {
                this.replayEncryptionKey = new SecretKeySpec(replayKeyBytes, "AES");
            } finally {
                Arrays.fill(replayKeyBytes, (byte) 0);
            }
        } finally {
            // The immutable config String is not retained by this bean; clear temporary key material.
            Arrays.fill(keyBytes, (byte) 0);
        }
    }

    /** Used by the startup guard without exposing the configured secret itself. */
    public boolean usesCompromisedSecret() {
        return compromisedSecret;
    }

    /** Encrypts the short-lived refresh replay response before it is persisted in Redis. */
    public String encryptRefreshReplay(String plaintext) {
        if (plaintext == null || plaintext.isEmpty()) {
            throw new IllegalArgumentException("Refresh replay payload is required");
        }
        byte[] plainBytes = plaintext.getBytes(StandardCharsets.UTF_8);
        if (plainBytes.length > MAX_REPLAY_PAYLOAD_BYTES) {
            Arrays.fill(plainBytes, (byte) 0);
            throw new IllegalArgumentException("Refresh replay payload is too large");
        }
        byte[] nonce = new byte[REPLAY_NONCE_BYTES];
        secureRandom.nextBytes(nonce);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, replayEncryptionKey, new GCMParameterSpec(REPLAY_TAG_BITS, nonce));
            cipher.updateAAD(REPLAY_ENCRYPTION_AAD);
            byte[] ciphertext = cipher.doFinal(plainBytes);
            byte[] payload = ByteBuffer.allocate(nonce.length + ciphertext.length)
                    .put(nonce).put(ciphertext).array();
            return "v1." + Base64.getUrlEncoder().withoutPadding().encodeToString(payload);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Could not encrypt refresh replay payload", e);
        } finally {
            Arrays.fill(plainBytes, (byte) 0);
            Arrays.fill(nonce, (byte) 0);
        }
    }

    /** Decrypts a versioned AES-GCM refresh replay payload; tampering is rejected. */
    public String decryptRefreshReplay(String encrypted) {
        if (encrypted == null || !encrypted.startsWith("v1.") || encrypted.length() > 24 * 1024) {
            throw new IllegalArgumentException("Invalid encrypted refresh replay payload");
        }
        final byte[] payload;
        try {
            payload = Base64.getUrlDecoder().decode(encrypted.substring(3));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid encrypted refresh replay payload", e);
        }
        if (payload.length < REPLAY_NONCE_BYTES + REPLAY_TAG_BITS / 8
                || payload.length > REPLAY_NONCE_BYTES + MAX_REPLAY_PAYLOAD_BYTES + REPLAY_TAG_BITS / 8) {
            Arrays.fill(payload, (byte) 0);
            throw new IllegalArgumentException("Invalid encrypted refresh replay payload");
        }
        byte[] nonce = Arrays.copyOfRange(payload, 0, REPLAY_NONCE_BYTES);
        byte[] ciphertext = Arrays.copyOfRange(payload, REPLAY_NONCE_BYTES, payload.length);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, replayEncryptionKey, new GCMParameterSpec(REPLAY_TAG_BITS, nonce));
            cipher.updateAAD(REPLAY_ENCRYPTION_AAD);
            byte[] plaintext = cipher.doFinal(ciphertext);
            try {
                return new String(plaintext, StandardCharsets.UTF_8);
            } finally {
                Arrays.fill(plaintext, (byte) 0);
            }
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException("Invalid encrypted refresh replay payload", e);
        } finally {
            Arrays.fill(payload, (byte) 0);
            Arrays.fill(nonce, (byte) 0);
            Arrays.fill(ciphertext, (byte) 0);
        }
    }

    private static boolean isCompromisedSecret(byte[] secretBytes) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(secretBytes);
            try {
                return COMPROMISED_SECRET_SHA256.equalsIgnoreCase(HexFormat.of().formatHex(digest));
            } finally {
                Arrays.fill(digest, (byte) 0);
            }
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private static byte[] deriveReplayEncryptionKey(byte[] signingSecret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(signingSecret, "HmacSHA256"));
            return mac.doFinal(REPLAY_ENCRYPTION_KDF_CONTEXT.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Could not derive refresh replay encryption key", e);
        }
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
