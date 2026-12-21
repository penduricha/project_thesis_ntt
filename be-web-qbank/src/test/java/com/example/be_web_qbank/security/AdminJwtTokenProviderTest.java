package com.example.be_web_qbank.security;

import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;

class AdminJwtTokenProviderTest {
    private static final String SECRET = "test-signing-secret-with-at-least-32-bytes";
    private final AdminJwtTokenProvider provider = new AdminJwtTokenProvider(SECRET);

    @Test
    void accessExpiryIsReturnedOnlyForValidAccessTokens() {
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.MOBILE, "00000000-0000-4000-8000-000000000007");
        String access = provider.generateAccessToken(7L, identity);
        Instant expiry = provider.accessTokenExpiresAt(access);
        assertNotNull(expiry);
        assertTrue(expiry.isAfter(Instant.now()));
        assertTrue(expiry.isBefore(Instant.now().plusSeconds(6 * 60)));

        assertNull(provider.accessTokenExpiresAt(provider.generateRefreshToken(7L, identity)));
        assertNull(provider.accessTokenExpiresAt("not-a-jwt"));
    }

    @Test
    void providerDoesNotExposeTheConfiguredSigningSecret() {
        assertThrows(NoSuchMethodException.class,
                () -> AdminJwtTokenProvider.class.getMethod("getConfiguredSecret"));
    }

    @Test
    void refreshReplayCipherRoundTripsAndRejectsTampering() {
        String plaintext = "access-token-value\nrefresh-token-value";
        String encrypted = provider.encryptRefreshReplay(plaintext);

        assertTrue(encrypted.startsWith("v1."));
        assertNotEquals(plaintext, encrypted);
        assertEquals(plaintext, provider.decryptRefreshReplay(encrypted));
        AdminJwtTokenProvider differentSecret = new AdminJwtTokenProvider(
                "different-test-secret-at-least-32-byte");
        assertThrows(IllegalArgumentException.class, () -> differentSecret.decryptRefreshReplay(encrypted));

        char replacement = encrypted.charAt(4) == 'A' ? 'B' : 'A';
        String tampered = encrypted.substring(0, 4) + replacement + encrypted.substring(5);
        assertThrows(IllegalArgumentException.class, () -> provider.decryptRefreshReplay(tampered));
    }

    @Test
    void expiredOrWrongSignatureAccessTokenHasNoUsableExpiry() {
        var key = Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8));
        String expired = Jwts.builder()
                .subject("7")
                .claim("token_type", "ACCESS")
                .expiration(new Date(0))
                .signWith(key)
                .compact();
        String wrongSignature = Jwts.builder()
                .subject("7")
                .claim("token_type", "ACCESS")
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor("different-test-secret-at-least-32-byte".getBytes(StandardCharsets.UTF_8)))
                .compact();

        assertNull(provider.accessTokenExpiresAt(expired));
        assertNull(provider.accessTokenExpiresAt(wrongSignature));
    }
}
