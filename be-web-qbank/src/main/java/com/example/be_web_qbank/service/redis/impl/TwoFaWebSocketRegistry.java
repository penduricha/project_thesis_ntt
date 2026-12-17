package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.security.AuthSessionStore;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Holds authenticated QBank 2FA-event sockets for this Spring instance. Events are invalidations only:
 * Vue must reload authoritative status over the authenticated REST API. Delivery is best effort; a reconnect
 * sends a ready frame and makes the client reload, so a missed frame cannot leave a stale badge indefinitely.
 */
@Slf4j
@Component
public class TwoFaWebSocketRegistry {

    public static final CloseStatus SESSION_REVOKED = new CloseStatus(4001, "session revoked");
    public static final CloseStatus BAD_FRAME = new CloseStatus(4002, "bad frame");
    public static final CloseStatus SLOW_CONSUMER = new CloseStatus(4003, "slow consumer");
    public static final CloseStatus IDLE_TIMEOUT = new CloseStatus(4000, "idle timeout");
    public static final CloseStatus ACCESS_TOKEN_EXPIRED = new CloseStatus(4004, "access token expired");

    private static final String INVALIDATION = "{\"type\":\"2fa.status.changed\",\"data\":{}}";

    private final Map<Long, CopyOnWriteArrayList<Connection>> byAdmin = new ConcurrentHashMap<>();
    private final Map<Connection, ScheduledFuture<?>> expiryTasks = new ConcurrentHashMap<>();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "2fa-ws-maintenance");
        thread.setDaemon(true);
        return thread;
    });
    private final ChatProperties properties;
    private final AuthSessionStore sessions;

    public TwoFaWebSocketRegistry(ChatProperties properties, AuthSessionStore sessions) {
        this.properties = properties;
        this.sessions = sessions;
    }

    @PostConstruct
    void startMaintenance() {
        long interval = Math.max(1_000L, properties.getWs().getSweepIntervalMs());
        scheduler.scheduleWithFixedDelay(this::sweep, interval, interval, TimeUnit.MILLISECONDS);
    }

    public int count(Long adminId) {
        List<Connection> connections = byAdmin.get(adminId);
        return connections == null ? 0 : connections.size();
    }

    /** Atomically enforce the per-admin socket limit before a connection is accepted. */
    public boolean register(Connection connection) {
        int max = properties.getWs().getMaxConnectionsPerAdmin();
        boolean[] added = {false};
        byAdmin.compute(connection.adminId(), (id, list) -> {
            CopyOnWriteArrayList<Connection> current = list != null ? list : new CopyOnWriteArrayList<>();
            if (current.size() < max) {
                current.add(connection);
                added[0] = true;
            }
            return current.isEmpty() ? null : current;
        });
        if (added[0]) scheduleExpiry(connection);
        return added[0];
    }

    public void unregister(Connection connection) {
        ScheduledFuture<?> task = expiryTasks.remove(connection);
        if (task != null) task.cancel(false);
        byAdmin.computeIfPresent(connection.adminId(), (id, list) -> {
            list.remove(connection);
            return list.isEmpty() ? null : list;
        });
    }

    /** Publish one status invalidation to every live web session for this admin. */
    public void publishStatusChanged(Long adminId) {
        List<Connection> connections = byAdmin.get(adminId);
        if (connections == null) return;
        for (Connection connection : connections) sendTo(connection, INVALIDATION);
    }

    /** Send a frame only after rechecking access-token expiry, server session and account status. */
    public void sendTo(Connection connection, String json) {
        if (!connection.isOpen()) {
            unregister(connection);
            return;
        }
        if (!enforceSession(connection)) return;
        try {
            connection.send(json);
        } catch (Exception e) {
            log.debug("2FA WS send failed for adminId={}, closing the slow connection", connection.adminId());
            unregister(connection);
            connection.close(SLOW_CONSUMER);
        }
    }

    /** Revalidate on outbound frames and maintenance sweeps; fail closed on Redis/DB errors. */
    public boolean enforceSession(Connection connection) {
        if (!connection.accessExpiresAt().isAfter(Instant.now())) {
            unregister(connection);
            connection.close(ACCESS_TOKEN_EXPIRED);
            return false;
        }
        AuthSessionStore.State state = sessions.state(connection.identity());
        if (state == AuthSessionStore.State.ACTIVE) return true;
        unregister(connection);
        connection.close(state == AuthSessionStore.State.REVOKED ? SESSION_REVOKED : CloseStatus.SERVER_ERROR);
        return false;
    }

    public List<Connection> snapshot() {
        List<Connection> all = new ArrayList<>();
        byAdmin.values().forEach(all::addAll);
        return all;
    }

    private void scheduleExpiry(Connection connection) {
        if (scheduler.isShutdown()) return;
        Instant expiry = connection.accessExpiresAt();
        if (!expiry.isAfter(Instant.now())) {
            unregister(connection);
            connection.close(ACCESS_TOKEN_EXPIRED);
            return;
        }
        long delayMillis = Math.max(1L, Duration.between(Instant.now(), expiry).toMillis());
        ScheduledFuture<?> task = scheduler.schedule(() -> {
            expiryTasks.remove(connection);
            if (!expiry.isAfter(Instant.now())) {
                unregister(connection);
                connection.close(ACCESS_TOKEN_EXPIRED);
            } else {
                // If the system clock moved backwards, wait only for the remaining lifetime.
                scheduleExpiry(connection);
            }
        }, delayMillis, TimeUnit.MILLISECONDS);
        expiryTasks.put(connection, task);
        if (!connection.isOpen() || !isRegistered(connection)) {
            ScheduledFuture<?> installed = expiryTasks.remove(connection);
            if (installed != null) installed.cancel(false);
        }
    }

    private boolean isRegistered(Connection connection) {
        List<Connection> connections = byAdmin.get(connection.adminId());
        return connections != null && connections.contains(connection);
    }

    private void sweep() {
        try {
            long idleLimitMs = properties.getWs().getIdleTimeoutSeconds() * 1_000L;
            for (Connection connection : snapshot()) {
                if (!enforceSession(connection)) continue;
                if (connection.idleMillis() > idleLimitMs) {
                    unregister(connection);
                    connection.close(IDLE_TIMEOUT);
                }
            }
        } catch (RuntimeException e) {
            // A periodic task must keep running after transient Redis/DB errors.
            log.warn("2FA WS maintenance sweep failed: {}", e.toString());
        }
    }

    @PreDestroy
    void closeEverything() {
        scheduler.shutdownNow();
        expiryTasks.values().forEach(task -> task.cancel(false));
        expiryTasks.clear();
        for (Connection connection : snapshot()) connection.close(CloseStatus.GOING_AWAY);
        byAdmin.clear();
    }

    /** A connection is bound to the identity/session and ACCESS-token expiry in its one-use ticket. */
    public static final class Connection {
        private final AuthSessionStore.Identity identity;
        private final Instant accessExpiresAt;
        private final WebSocketSession session;
        private volatile long lastSeenNanos = System.nanoTime();

        public Connection(AuthSessionStore.Identity identity, Instant accessExpiresAt, WebSocketSession session) {
            this.identity = identity;
            this.accessExpiresAt = accessExpiresAt;
            this.session = session;
        }

        public Long adminId() { return identity.adminId(); }
        public AuthSessionStore.Identity identity() { return identity; }
        public Instant accessExpiresAt() { return accessExpiresAt; }
        public boolean isOpen() { return session.isOpen(); }
        public void touch() { lastSeenNanos = System.nanoTime(); }
        public long idleMillis() { return (System.nanoTime() - lastSeenNanos) / 1_000_000L; }

        public void send(String json) throws java.io.IOException {
            session.sendMessage(new TextMessage(json));
        }

        public void close(CloseStatus status) {
            try {
                session.close(status);
            } catch (java.io.IOException | RuntimeException ignored) {
                // The connection may already be closed.
            }
        }
    }
}
