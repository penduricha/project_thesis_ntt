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

import java.time.Duration;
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
        when(provider.parseRefreshTokenAdminId("token")).thenReturn(7L);
        AdminRefreshToken stored = new AdminRefreshToken();
        when(refresh.findAdminRefreshTokenByJwtToken("token")).thenReturn(stored);
        when(values.setIfAbsent(anyString(), eq("1"), eq(Duration.ofDays(31)))).thenReturn(true, false);
        AdminTokenServiceImpl service = new AdminTokenServiceImpl(mock(AdminAccessTokenRepository.class),
                refresh, mock(AdminRepository.class), provider, redis, mock(AuthSessionStore.class));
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
        when(refresh.findAdminRefreshTokenByJwtToken("token")).thenReturn(new AdminRefreshToken());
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
        when(accessTokens.findAdminAccessTokenByJwtToken("access")).thenReturn(stored);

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
        AdminRefreshToken newStored = new AdminRefreshToken();
        when(refresh.findAdminRefreshTokenByJwtToken(oldRefresh)).thenReturn(oldStored);
        when(refresh.findAdminRefreshTokenByJwtToken(refreshToken)).thenReturn(newStored);
        AdminAccessTokenRepository accessTokens = mock(AdminAccessTokenRepository.class);

        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        when(provider.parseRefreshTokenAdminId(oldRefresh)).thenReturn(7L);
        when(provider.parseIdentity(oldRefresh, "REFRESH")).thenReturn(identity);
        when(provider.parseIdentity(refreshToken, "REFRESH")).thenReturn(identity);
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

        assertEquals(new AdminTokenServiceImpl.RefreshReplay(7L, access, refreshToken),
                service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));
        assertNull(service.findRefreshReplay(oldRefresh, otherRequestId, AuthSessionStore.Client.MOBILE));
        assertNull(service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.WEB));
        assertFalse(service.isRefreshRotationPending(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));

        when(provider.parseRefreshTokenAdminId(refreshToken)).thenReturn(7L);
        assertTrue(service.removeAdminRefreshTokenByJwtToken(refreshToken, "c".repeat(64)));
        assertNull(service.findRefreshReplay(oldRefresh, requestId, AuthSessionStore.Client.MOBILE));
    }
}
