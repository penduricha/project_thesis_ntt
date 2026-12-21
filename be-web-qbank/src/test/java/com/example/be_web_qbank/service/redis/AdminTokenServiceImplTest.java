package com.example.be_web_qbank.service.redis;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.model.redis.AdminAccessToken;
import com.example.be_web_qbank.model.redis.AdminRefreshToken;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.redis.AdminAccessTokenRepository;
import com.example.be_web_qbank.repository.redis.AdminRefreshTokenRepository;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AdminTokenServiceImplTest {
    @Test
    void refreshConsumptionUsesOneDistributedClaim() {
        AdminRefreshTokenRepository refresh = mock(AdminRefreshTokenRepository.class);
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked") ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        when(provider.parseRefreshTokenAdminId("token")).thenReturn(7L);
        when(provider.parseIdentity("token", "REFRESH")).thenReturn(identity);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);
        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        AdminRefreshToken stored = new AdminRefreshToken();
        stored.setAdminId(7L);
        when(refresh.findAdminRefreshTokenByTokenHash(tokenHash("token"))).thenReturn(stored);
        when(values.setIfAbsent(anyString(), eq("1"), eq(Duration.ofDays(31)))).thenReturn(true, false);
        AdminTokenServiceImpl service = new AdminTokenServiceImpl(mock(AdminAccessTokenRepository.class),
                refresh, admins, provider, redis, sessions);
        assertTrue(service.removeAdminRefreshTokenByJwtToken("token"));
        assertFalse(service.removeAdminRefreshTokenByJwtToken("token"));
        verify(refresh, times(1)).delete(stored);
    }

    @Test
    void disabledAccountCannotUseStoredRefreshToken() {
        AdminRefreshTokenRepository refresh = mock(AdminRefreshTokenRepository.class);
        AdminRepository admins = mock(AdminRepository.class);
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        AdminRefreshToken stored = new AdminRefreshToken();
        stored.setAdminId(7L);
        when(refresh.findAdminRefreshTokenByTokenHash(tokenHash("token"))).thenReturn(stored);
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        when(provider.parseIdentity("token", "REFRESH")).thenReturn(identity);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);
        Admin admin = new Admin(); admin.setAccountStatus(AccountStatus.DISABLED);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        AdminTokenServiceImpl service = new AdminTokenServiceImpl(mock(AdminAccessTokenRepository.class), refresh, admins, provider, redis, sessions);
        assertFalse(service.findAdminRefreshTokenByJwtToken("token"));
        admin.setAccountStatus(AccountStatus.ACTIVE);
        assertTrue(service.findAdminRefreshTokenByJwtToken("token"));
    }

    @Test
    void accessValidationReturnsRoleFromOneFreshAccountReadAndHonorsImmediateLock() {
        AdminAccessTokenRepository accessTokens = mock(AdminAccessTokenRepository.class);
        AdminAccessToken stored = new AdminAccessToken();
        stored.setAdminId(7L);
        when(accessTokens.findAdminAccessTokenByTokenHash(tokenHash("access"))).thenReturn(stored);

        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setAdminId(7L);
        admin.setRole(Role.LECTURER);
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);

        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        when(provider.parseIdentity("access", "ACCESS")).thenReturn(identity);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);

        AdminTokenServiceImpl service = new AdminTokenServiceImpl(accessTokens,
                mock(AdminRefreshTokenRepository.class), admins, provider,
                mock(StringRedisTemplate.class), sessions);

        var authenticated = service.authenticateAccessToken("access", AuthSessionStore.Client.WEB);
        assertTrue(authenticated.isPresent());
        assertEquals(identity, authenticated.get().identity());
        assertEquals(Role.LECTURER, authenticated.get().role());
        verify(admins, times(1)).findAdminByAdminId(7L);

        admin.setRole(Role.ADMIN);
        var updatedRole = service.authenticateAccessToken("access", AuthSessionStore.Client.WEB);
        assertTrue(updatedRole.isPresent());
        assertEquals(Role.ADMIN, updatedRole.get().role(), "role changes are visible on the next request");
        verify(admins, times(2)).findAdminByAdminId(7L);

        for (AccountStatus blocked : new AccountStatus[]{
                AccountStatus.PENDING, AccountStatus.LOCKED, AccountStatus.DISABLED}) {
            admin.setAccountStatus(blocked);
            assertTrue(service.authenticateAccessToken("access", AuthSessionStore.Client.WEB).isEmpty(),
                    "the next request must observe " + blocked + " without waiting for a cache TTL");
        }
        verify(admins, times(5)).findAdminByAdminId(7L);

        when(admins.findAdminByAdminId(7L)).thenReturn(null);
        assertTrue(service.authenticateAccessToken("access", AuthSessionStore.Client.WEB).isEmpty(),
                "a deleted account must fail closed");
        verify(admins, times(6)).findAdminByAdminId(7L);

        assertTrue(service.authenticateAccessToken("access", AuthSessionStore.Client.MOBILE).isEmpty(),
                "a web token must not be accepted for the mobile/chat chain");
        verify(admins, times(6)).findAdminByAdminId(7L);
    }

    @Test
    void refreshReplayIsBoundToRequestIdAndOnlyReturnsAnActiveTokenPair() {
        String oldRefresh = "old-refresh-token";
        String requestId = "a".repeat(64);
        String otherRequestId = "b".repeat(64);
        String access = "new-access-token";
        String refreshToken = "new-refresh-token";
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007");

        AdminRefreshTokenRepository refresh = mock(AdminRefreshTokenRepository.class);
        AdminRefreshToken oldStored = new AdminRefreshToken();
        oldStored.setAdminId(7L);
        AdminRefreshToken newStored = new AdminRefreshToken();
        newStored.setAdminId(7L);
        when(refresh.findAdminRefreshTokenByTokenHash(tokenHash(oldRefresh))).thenReturn(oldStored);
        when(refresh.findAdminRefreshTokenByTokenHash(tokenHash(refreshToken))).thenReturn(newStored);
        AdminAccessTokenRepository accessTokens = mock(AdminAccessTokenRepository.class);

        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        AdminJwtTokenProvider provider = spy(new AdminJwtTokenProvider(
                "test-refresh-replay-encryption-secret-at-least-32-bytes"));
        doReturn(7L).when(provider).parseRefreshTokenAdminId(oldRefresh);
        doReturn(identity).when(provider).parseIdentity(oldRefresh, "REFRESH");
        doReturn(identity).when(provider).parseIdentity(refreshToken, "REFRESH");
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);

        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked") ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        Map<String, String> redisValues = new HashMap<>();
        when(values.get(anyString())).thenAnswer(invocation -> redisValues.get(invocation.getArgument(0)));
        when(values.setIfAbsent(anyString(), anyString(), eq(Duration.ofDays(31)))).thenAnswer(invocation -> {
            String key = invocation.getArgument(0);
            String value = invocation.getArgument(1);
            return redisValues.putIfAbsent(key, value) == null;
        });
        when(redis.hasKey(anyString())).thenAnswer(invocation -> redisValues.containsKey(invocation.getArgument(0)));
        doAnswer(invocation -> {
            redisValues.put(invocation.getArgument(0), invocation.getArgument(1));
            return null;
        }).when(values).set(anyString(), anyString(), eq(Duration.ofMinutes(10)));

        AdminTokenServiceImpl service = new AdminTokenServiceImpl(accessTokens, refresh, admins, provider, redis, sessions);
        assertTrue(service.removeAdminRefreshTokenByJwtToken(oldRefresh, requestId));
        service.storeRefreshReplay(oldRefresh, requestId, identity, access, refreshToken);
        assertTrue(redisValues.values().stream().anyMatch(value -> value.startsWith("v1.")
                && !value.contains(access) && !value.contains(refreshToken)),
                "Redis replay value must not contain raw bearer tokens");

        assertEquals(new AdminTokenServiceImpl.RefreshReplay(7L, access, refreshToken),
                service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));
        assertNull(service.findRefreshReplay(oldRefresh, otherRequestId, AuthSessionStore.Client.MOBILE));
        assertNull(service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.WEB));
        assertFalse(service.isRefreshRotationPending(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));

        when(provider.parseRefreshTokenAdminId(refreshToken)).thenReturn(7L);
        assertTrue(service.removeAdminRefreshTokenByJwtToken(refreshToken, "c".repeat(64)));
        assertNull(service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));
    }

    @Test
    void newRedisTokenRecordsStoreOnlySha256Digests() {
        AdminAccessTokenRepository access = mock(AdminAccessTokenRepository.class);
        AdminRefreshTokenRepository refresh = mock(AdminRefreshTokenRepository.class);
        AdminTokenServiceImpl service = new AdminTokenServiceImpl(access, refresh,
                mock(AdminRepository.class), mock(AdminJwtTokenProvider.class),
                mock(StringRedisTemplate.class), mock(AuthSessionStore.class));

        String accessJwt = "raw-access-jwt-for-test";
        AdminAccessToken accessRecord = new AdminAccessToken();
        accessRecord.setAdminId(7L);
        accessRecord.setJwtToken(accessJwt);
        assertTrue(service.addAdminAccessToken(accessRecord));
        assertNull(accessRecord.getJwtToken());
        assertEquals(tokenHash(accessJwt), accessRecord.getTokenHash());
        verify(access).save(accessRecord);

        String refreshJwt = "raw-refresh-jwt-for-test";
        AdminRefreshToken refreshRecord = new AdminRefreshToken();
        refreshRecord.setAdminId(7L);
        refreshRecord.setJwtToken(refreshJwt);
        assertTrue(service.addAdminRefreshToken(refreshRecord));
        assertNull(refreshRecord.getJwtToken());
        assertEquals(tokenHash(refreshJwt), refreshRecord.getTokenHash());
        verify(refresh).save(refreshRecord);
    }

    @Test
    void validLegacyAccessTokenIsMigratedFromRawJwtToDigestOnUse() {
        String rawJwt = "legacy-access-token";
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        AdminAccessTokenRepository access = mock(AdminAccessTokenRepository.class);
        AdminAccessToken legacy = new AdminAccessToken();
        legacy.setAdminAccessTokenId(3L);
        legacy.setAdminId(7L);
        legacy.setJwtToken(rawJwt);
        when(access.findAdminAccessTokenByJwtToken(rawJwt)).thenReturn(legacy);
        when(access.save(legacy)).thenReturn(legacy);

        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        when(provider.parseIdentity(rawJwt, "ACCESS")).thenReturn(identity);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);
        Admin admin = new Admin();
        admin.setAdminId(7L);
        admin.setAccountStatus(AccountStatus.DISABLED);
        AdminRepository admins = mock(AdminRepository.class);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);

        AdminTokenServiceImpl service = new AdminTokenServiceImpl(access,
                mock(AdminRefreshTokenRepository.class), admins, provider,
                mock(StringRedisTemplate.class), sessions);
        assertTrue(service.authenticateAccessToken(rawJwt, AuthSessionStore.Client.WEB).isEmpty());
        assertNull(legacy.getTokenHash(), "a blocked account must not trigger legacy-token migration");
        verify(access, never()).save(any(AdminAccessToken.class));

        admin.setAccountStatus(AccountStatus.ACTIVE);
        legacy.setAdminId(8L);
        assertTrue(service.authenticateAccessToken(rawJwt, AuthSessionStore.Client.WEB).isEmpty());
        assertNull(legacy.getTokenHash(), "a record with a different admin must not be migrated");
        verify(access, never()).save(any(AdminAccessToken.class));

        legacy.setAdminId(7L);
        assertTrue(service.authenticateAccessToken(rawJwt, AuthSessionStore.Client.WEB).isPresent());
        assertNull(legacy.getJwtToken());
        assertEquals(tokenHash(rawJwt), legacy.getTokenHash());
        verify(access).save(legacy);
    }

    @Test
    void legacyRefreshTokenIsMigratedOnlyAfterAccountValidation() {
        String rawJwt = "legacy-refresh-token";
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        AdminRefreshTokenRepository refresh = mock(AdminRefreshTokenRepository.class);
        AdminRefreshToken legacy = new AdminRefreshToken();
        legacy.setAdminRefreshTokenId(4L);
        legacy.setAdminId(7L);
        legacy.setJwtToken(rawJwt);
        when(refresh.findAdminRefreshTokenByJwtToken(rawJwt)).thenReturn(legacy);
        when(refresh.save(legacy)).thenReturn(legacy);

        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        when(provider.parseIdentity(rawJwt, "REFRESH")).thenReturn(identity);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        when(sessions.isActive(identity)).thenReturn(true);
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.DISABLED);
        AdminRepository admins = mock(AdminRepository.class);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);

        AdminTokenServiceImpl service = new AdminTokenServiceImpl(mock(AdminAccessTokenRepository.class), refresh,
                admins, provider, mock(StringRedisTemplate.class), sessions);
        assertFalse(service.findAdminRefreshTokenByJwtToken(rawJwt));
        assertNull(legacy.getTokenHash(), "a blocked account must not trigger legacy-token migration");
        verify(refresh, never()).save(any(AdminRefreshToken.class));

        admin.setAccountStatus(AccountStatus.ACTIVE);
        legacy.setAdminId(8L);
        assertFalse(service.findAdminRefreshTokenByJwtToken(rawJwt));
        assertNull(legacy.getTokenHash(), "a record with a different admin must not be migrated");
        verify(refresh, never()).save(any(AdminRefreshToken.class));

        legacy.setAdminId(7L);
        assertTrue(service.findAdminRefreshTokenByJwtToken(rawJwt));
        assertNull(legacy.getJwtToken());
        assertEquals(tokenHash(rawJwt), legacy.getTokenHash());
        verify(refresh).save(legacy);
    }

    private static String tokenHash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
