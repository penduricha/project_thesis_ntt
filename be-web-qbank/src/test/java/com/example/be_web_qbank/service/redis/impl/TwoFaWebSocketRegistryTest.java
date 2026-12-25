package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.security.AuthSessionStore;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class TwoFaWebSocketRegistryTest {
    @Test
    void publishesInvalidationOnlyToTheMatchingAdmin() throws Exception {
        var sessions = mock(AuthSessionStore.class);
        when(sessions.state(any())).thenReturn(AuthSessionStore.State.ACTIVE);
        var registry = new TwoFaWebSocketRegistry(new ChatProperties(), sessions);
        var session = mock(WebSocketSession.class);
        when(session.isOpen()).thenReturn(true);
        var identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-4000-8000-000000000007");
        var connection = new TwoFaWebSocketRegistry.Connection(identity, Instant.now().plusSeconds(60), session);

        try {
            assertTrue(registry.register(connection));
            registry.publishStatusChanged(7L);
            org.mockito.ArgumentCaptor<TextMessage> captor = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
            verify(session).sendMessage(captor.capture());
            assertEquals("{\"type\":\"2fa.status.changed\",\"data\":{}}", captor.getValue().getPayload());
        } finally {
            registry.closeEverything();
        }
    }
}
