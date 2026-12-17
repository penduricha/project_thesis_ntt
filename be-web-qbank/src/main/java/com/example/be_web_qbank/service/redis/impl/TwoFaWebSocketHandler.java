package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PongMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.time.Instant;

/** Authenticated, server-push-only WebSocket for the current admin's 2FA status invalidations. */
@Slf4j
@Component
public class TwoFaWebSocketHandler extends TextWebSocketHandler {

    public static final String PATH = "/web/admin/2fa/events/ws";
    public static final String ATTR_IDENTITY = "twofa.ws.identity";
    public static final String ATTR_ACCESS_EXPIRES_AT = "twofa.ws.accessExpiresAt";
    public static final String ATTR_CONNECTION = "twofa.ws.connection";

    private final TwoFaWebSocketRegistry registry;
    private final ObjectMapper objectMapper;
    private final ChatProperties properties;

    public TwoFaWebSocketHandler(TwoFaWebSocketRegistry registry, ObjectMapper objectMapper,
                                 ChatProperties properties) {
        this.registry = registry;
        this.objectMapper = objectMapper;
        this.properties = properties;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        Object identityValue = session.getAttributes().get(ATTR_IDENTITY);
        Object expiryValue = session.getAttributes().get(ATTR_ACCESS_EXPIRES_AT);
        if (!(identityValue instanceof AuthSessionStore.Identity identity)
                || !(expiryValue instanceof Instant accessExpiresAt)
                || identity.client() != AuthSessionStore.Client.WEB
                || !accessExpiresAt.isAfter(Instant.now())) {
            closeQuietly(session, CloseStatus.POLICY_VIOLATION);
            return;
        }

        ChatProperties.Ws ws = properties.getWs();
        WebSocketSession decorated = new ConcurrentWebSocketSessionDecorator(
                session, ws.getSendTimeLimitMs(), ws.getSendBufferBytes());
        TwoFaWebSocketRegistry.Connection connection =
                new TwoFaWebSocketRegistry.Connection(identity, accessExpiresAt, decorated);
        session.getAttributes().put(ATTR_CONNECTION, connection);

        if (!registry.register(connection)) {
            connection.close(new CloseStatus(CloseStatus.POLICY_VIOLATION.getCode(), "too many connections"));
            return;
        }
        ObjectNode data = objectMapper.createObjectNode()
                .put("adminId", identity.adminId())
                .put("serverTime", Instant.now().toString())
                .put("pingIntervalSec", Math.max(5, ws.getPingIntervalSeconds()));
        registry.sendTo(connection, frame("ready", data));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        TwoFaWebSocketRegistry.Connection connection = connection(session);
        if (connection == null) return;
        connection.touch();
        if (message.getPayloadLength() > properties.getWs().getMaxClientFrameBytes()) {
            close(connection, TwoFaWebSocketRegistry.BAD_FRAME);
            return;
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(message.getPayload());
        } catch (Exception e) {
            close(connection, TwoFaWebSocketRegistry.BAD_FRAME);
            return;
        }
        if (root == null || !root.isObject()) {
            close(connection, TwoFaWebSocketRegistry.BAD_FRAME);
            return;
        }
        String type = root.path("type").asText("");
        if ("ping".equals(type)) {
            ObjectNode data = objectMapper.createObjectNode();
            JsonNode timestamp = root.path("data").path("t");
            if (timestamp.isMissingNode() || timestamp.isNull()) data.putNull("t");
            else data.set("t", timestamp);
            registry.sendTo(connection, frame("pong", data));
        } else {
            ObjectNode data = objectMapper.createObjectNode()
                    .put("code", "UNKNOWN_TYPE")
                    .put("message", "Only ping frames are accepted.");
            registry.sendTo(connection, frame("error", data));
        }
    }

    @Override
    protected void handlePongMessage(WebSocketSession session, PongMessage message) {
        TwoFaWebSocketRegistry.Connection connection = connection(session);
        if (connection != null) connection.touch();
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("2FA WS transport error for session {}", session.getId());
        TwoFaWebSocketRegistry.Connection connection = connection(session);
        if (connection != null) registry.unregister(connection);
        closeQuietly(session, CloseStatus.SERVER_ERROR);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        TwoFaWebSocketRegistry.Connection connection = connection(session);
        if (connection != null) registry.unregister(connection);
    }

    private TwoFaWebSocketRegistry.Connection connection(WebSocketSession session) {
        Object value = session.getAttributes().get(ATTR_CONNECTION);
        return value instanceof TwoFaWebSocketRegistry.Connection connection ? connection : null;
    }

    private void close(TwoFaWebSocketRegistry.Connection connection, CloseStatus status) {
        registry.unregister(connection);
        connection.close(status);
    }

    private String frame(String type, ObjectNode data) {
        ObjectNode root = objectMapper.createObjectNode();
        root.put("type", type);
        root.set("data", data);
        return root.toString();
    }

    private static void closeQuietly(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (Exception ignored) {
            // The session may already be closed.
        }
    }
}
