package com.example.be_web_qbank.chat.ws;

import com.example.be_web_qbank.security.AuthSessionStore;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.io.IOException;
import java.time.Instant;
import java.util.Objects;

/** A WebSocket connection bound to both its server-side session and ACCESS-token expiry. */
public final class ChatConnection {

    /** Session attribute containing this wrapper for the handler. */
    public static final String ATTR = "chat.connection";

    private final AuthSessionStore.Identity identity;
    private final Instant accessExpiresAt;
    private final WebSocketSession session;
    private volatile long lastSeenNanos = System.nanoTime();

    public ChatConnection(AuthSessionStore.Identity identity, Instant accessExpiresAt, WebSocketSession decoratedSession) {
        this.identity = Objects.requireNonNull(identity, "identity");
        this.accessExpiresAt = Objects.requireNonNull(accessExpiresAt, "accessExpiresAt");
        this.session = Objects.requireNonNull(decoratedSession, "decoratedSession");
    }

    public Long adminId() { return identity.adminId(); }
    public AuthSessionStore.Identity identity() { return identity; }
    public Instant accessExpiresAt() { return accessExpiresAt; }
    public String sessionId() { return session.getId(); }
    public boolean isOpen() { return session.isOpen(); }

    /** Record that a client frame was observed. */
    public void touch() { lastSeenNanos = System.nanoTime(); }

    public long idleMillis() {
        return (System.nanoTime() - lastSeenNanos) / 1_000_000L;
    }

    public void send(String json) throws IOException {
        session.sendMessage(new TextMessage(json));
    }

    public void close(CloseStatus status) {
        try {
            session.close(status);
        } catch (IOException | RuntimeException ignored) {
            // The connection may already be closed.
        }
    }
}
