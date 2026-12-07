package com.example.be_web_qbank.security;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceClientConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Opt-in: isolated disposable Redis only; no HTTP, database or browser is involved. */
@EnabledIfEnvironmentVariable(named = "RUN_REDIS_INTEGRATION", matches = "true")
class AuthSessionRedisIntegrationTest {
    private LettuceConnectionFactory factory;
    private StringRedisTemplate redis;
    private AuthSessionStore store;
    private AdminRepository admins;
    private long adminId;

    @BeforeEach void setup() {
        String host = System.getenv().getOrDefault("TEST_REDIS_HOST", "127.0.0.1");
        int port = Integer.parseInt(System.getenv().getOrDefault("TEST_REDIS_PORT", "6379"));
        factory = new LettuceConnectionFactory(new RedisStandaloneConfiguration(host, port));
        factory.afterPropertiesSet();
        factory.start();
        redis = new StringRedisTemplate(factory);
        redis.afterPropertiesSet();
        try (var connection = factory.getConnection()) { assertEquals("PONG", connection.ping()); }
        admins = mock(AdminRepository.class);
        store = new AuthSessionStore(redis, admins, new ObjectMapper().findAndRegisterModules(), true);
        adminId = ThreadLocalRandom.current().nextLong(1_000_000_000L, Long.MAX_VALUE);
    }

    @AfterEach void cleanup() {
        // Delete only this test's random identity; never FLUSHDB.
        if (redis != null) {
            Set<String> keys = redis.keys("auth:*:{" + adminId + "}*");
            if (keys != null && !keys.isEmpty()) redis.delete(keys);
        }
        if (factory != null) factory.destroy();
    }

    @Test void realRedisSessionIsolationAndRevocation() {
        var web = store.open(adminId, AuthSessionStore.Client.WEB, "browser", "web", "test").orElseThrow();
        var mobile = store.open(adminId, AuthSessionStore.Client.MOBILE, "phone", "android", "test").orElseThrow();
        assertTrue(store.isActive(web));
        assertTrue(store.isActive(mobile));
        assertTrue(store.touch(web));
        assertFalse(store.open(adminId, AuthSessionStore.Client.MOBILE, "other", "android", "test").isPresent());
        // Existing sessions without the rollout marker are not silently promoted.
        AuthSessionStore legacy = new AuthSessionStore(redis, admins, new ObjectMapper().findAndRegisterModules(), false);
        assertFalse(legacy.isActive(web));
        assertTrue(store.revoke(web));
        assertFalse(store.isActive(web));
        assertTrue(store.wasRevoked(web));
        assertFalse(store.revoke(web));
        assertTrue(store.isActive(mobile));
        assertTrue(store.revoke(mobile));
        assertFalse(store.isActive(mobile));
        assertTrue(store.open(adminId, AuthSessionStore.Client.MOBILE, "new", "android", "test").isPresent());
    }

    @Test void concurrentMobileLoginsHaveOneWinner() throws Exception {
        int n = 12;
        var executor = Executors.newFixedThreadPool(n);
        CountDownLatch ready = new CountDownLatch(n), start = new CountDownLatch(1);
        try {
            List<Future<Boolean>> results = java.util.stream.IntStream.range(0, n)
                .mapToObj(i -> executor.submit((Callable<Boolean>) () -> {
                    ready.countDown();
                    if (!start.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout");
                    return store.open(adminId, AuthSessionStore.Client.MOBILE, "phone", "android", "test").isPresent();
                })).toList();
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            long winners = 0;
            for (Future<Boolean> result : results) if (result.get(20, TimeUnit.SECONDS)) winners++;
            assertEquals(1, winners);
        } finally {
            start.countDown();
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(20, TimeUnit.SECONDS));
        }
    }

    @Test void liveSessionReflectsAccountDisablement() {
        var session = store.open(adminId, AuthSessionStore.Client.WEB, null, null, null).orElseThrow();
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findAdminByAdminId(adminId)).thenReturn(admin);
        assertEquals(AuthSessionStore.State.ACTIVE, store.state(session));
        admin.setAccountStatus(AccountStatus.DISABLED);
        assertEquals(AuthSessionStore.State.REVOKED, store.state(session));
    }

    @Test void unavailableRedisDoesNotAuthorize() {
        // Reserve a currently-unused loopback port without starting a server.
        try (var socket = new java.net.ServerSocket(0)) {
            int unusedPort = socket.getLocalPort();
            var config = LettuceClientConfiguration.builder().commandTimeout(Duration.ofMillis(500)).build();
            var unavailable = new LettuceConnectionFactory(new RedisStandaloneConfiguration("127.0.0.1", unusedPort), config);
            unavailable.afterPropertiesSet();
            unavailable.start();
            try {
                var template = new StringRedisTemplate(unavailable);
                template.afterPropertiesSet();
                var offline = new AuthSessionStore(template, admins, new ObjectMapper().findAndRegisterModules(), true);
                var id = new AuthSessionStore.Identity(adminId, AuthSessionStore.Client.WEB, java.util.UUID.randomUUID().toString());
                assertEquals(AuthSessionStore.State.UNAVAILABLE, offline.state(id));
                assertThrows(RuntimeException.class, () -> offline.isActive(id));
            } finally { unavailable.destroy(); }
        } catch (java.io.IOException e) { throw new AssertionError(e); }
    }
}
