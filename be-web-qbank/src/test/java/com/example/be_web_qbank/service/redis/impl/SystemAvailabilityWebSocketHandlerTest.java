package com.example.be_web_qbank.service.redis.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SystemAvailabilityWebSocketHandlerTest {
    @Test
    void readyAndPongProveTheSpringSocketRoundTrip() throws Exception {
        var handler = new SystemAvailabilityWebSocketHandler(new ObjectMapper());
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("health-test");
        when(session.isOpen()).thenReturn(true);

        try {
            handler.afterConnectionEstablished(session);
            handler.handleTextMessage(session,
                    new TextMessage("{\"type\":\"ping\",\"data\":{\"t\":\"123\"}}"));

            var captor = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
            verify(session, times(2)).sendMessage(captor.capture());
            List<String> frames = captor.getAllValues().stream().map(TextMessage::getPayload).toList();
            assertTrue(frames.get(0).contains("\"type\":\"ready\""));
            assertTrue(frames.get(1).contains("\"type\":\"pong\""));
            assertTrue(frames.get(1).contains("\"t\":\"123\""));
        } finally {
            handler.stopSweeper();
        }
    }
}
