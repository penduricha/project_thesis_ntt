package com.example.be_web_qbank.service.redis.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Read-only liveness socket for QBank. It exposes no account or application data; a ready/pong round-trip proves
 * that the browser's configured API route reaches Spring, even on the public login page where no auth ticket exists.
 */
@Component
public class SystemAvailabilityWebSocketHandler extends TextWebSocketHandler {

    public static final String PATH = "/web/system/availability/ws";
    private static final int PING_INTERVAL_SECONDS = 12;
    private static final long IDLE_LIMIT_MILLIS = 45_000L;
    private static final int MAX_FRAME_BYTES = 1_024;
    private static final long MIN_PING_INTERVAL_NANOS = TimeUnit.SECONDS.toNanos(1);
    private static final double PING_BURST_CAPACITY = 3.0;
    private static final CloseStatus BAD_FRAME = new CloseStatus(4002, "bad frame");
    private static final CloseStatus PING_RATE_LIMITED = new CloseStatus(4003, "ping rate exceeded");

    private final ObjectMapper objectMapper;
    private final Map<String, HealthConnection> connections = new ConcurrentHashMap<>();
    private final ScheduledExecutorService sweeper = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "system-availability-ws-sweeper");
        thread.setDaemon(true);
        return thread;
    });

    public SystemAvailabilityWebSocketHandler(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    void startSweeper() {
        sweeper.scheduleWithFixedDelay(this::sweep, 15, 15, TimeUnit.SECONDS);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        WebSocketSession decorated = new ConcurrentWebSocketSessionDecorator(session, 3_000, 4_096);
        HealthConnection connection = new HealthConnection(decorated);
        connections.put(session.getId(), connection);
        ObjectNode data = objectMapper.createObjectNode()
                .put("pingIntervalSec", PING_INTERVAL_SECONDS);
        send(session.getId(), frame("ready", data));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        HealthConnection connection = connections.get(session.getId());
        if (connection == null) return;
        if (message.getPayloadLength() > MAX_FRAME_BYTES) {
            close(session.getId(), BAD_FRAME);
            return;
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(message.getPayload());
        } catch (Exception e) {
            close(session.getId(), BAD_FRAME);
            return;
        }
        if (root == null || !root.isObject() || !"ping".equals(root.path("type").asText(""))) {
            close(session.getId(), BAD_FRAME);
            return;
        }
        if (!connection.recordPing()) {
            close(session.getId(), PING_RATE_LIMITED);
            return;
        }
        ObjectNode data = objectMapper.createObjectNode();
        JsonNode timestamp = root.path("data").path("t");
        if (timestamp.isMissingNode() || timestamp.isNull()) data.putNull("t");
        else data.set("t", timestamp);
        send(session.getId(), frame("pong", data));
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        close(session.getId(), CloseStatus.SERVER_ERROR);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        connections.remove(session.getId());
    }

    private void send(String sessionId, String frame) {
        HealthConnection connection = connections.get(sessionId);
        if (connection == null || !connection.session().isOpen()) {
            connections.remove(sessionId);
            return;
        }
        try {
            connection.session().sendMessage(new TextMessage(frame));
        } catch (Exception e) {
            close(sessionId, CloseStatus.SERVER_ERROR);
        }
    }

    private void close(String sessionId, CloseStatus status) {
        HealthConnection connection = connections.remove(sessionId);
        if (connection == null) return;
        try {
            connection.session().close(status);
        } catch (Exception ignored) {
            // Already closed.
        }
    }

    private void sweep() {
        long now = System.nanoTime();
        connections.forEach((id, connection) -> {
            if (!connection.session().isOpen() || (now - connection.lastSeenNanos()) / 1_000_000L > IDLE_LIMIT_MILLIS) {
                close(id, CloseStatus.GOING_AWAY);
            }
        });
    }

    private String frame(String type, ObjectNode data) {
        ObjectNode root = objectMapper.createObjectNode();
        root.put("type", type);
        root.set("data", data);
        return root.toString();
    }

    @PreDestroy
    void stopSweeper() {
        sweeper.shutdownNow();
        connections.keySet().forEach(id -> close(id, CloseStatus.GOING_AWAY));
    }

    private static final class HealthConnection {
        private final WebSocketSession session;
        private volatile long lastSeenNanos = System.nanoTime();
        private double pingTokens = PING_BURST_CAPACITY;
        private long tokenRefillNanos = lastSeenNanos;

        private HealthConnection(WebSocketSession session) { this.session = session; }
        WebSocketSession session() { return session; }
        long lastSeenNanos() { return lastSeenNanos; }

        /** Allow a small burst for probes/visibility changes, then refill at one ping per second. */
        synchronized boolean recordPing() {
            long now = System.nanoTime();
            double refill = (now - tokenRefillNanos) / (double) MIN_PING_INTERVAL_NANOS;
            pingTokens = Math.min(PING_BURST_CAPACITY, pingTokens + refill);
            tokenRefillNanos = now;
            if (pingTokens < 1.0) return false;
            pingTokens -= 1.0;
            lastSeenNanos = now;
            return true;
        }
    }
}
