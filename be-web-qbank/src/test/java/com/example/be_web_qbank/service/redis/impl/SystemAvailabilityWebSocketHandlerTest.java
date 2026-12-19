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
    void allowsAShortProbeBurstButBoundsExcessiveBurst() throws Exception {
        var handler = new SystemAvailabilityWebSocketHandler(new ObjectMapper());
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("health-burst-test");
        when(session.isOpen()).thenReturn(true);

        try {
            handler.afterConnectionEstablished(session);
            for (int i = 1; i <= 3; i++) {
                handler.handleTextMessage(session, new TextMessage(
                        "{\"type\":\"ping\",\"data\":{\"t\":\"" + i + "\"}}"));
            }
            verify(session, times(4)).sendMessage(org.mockito.ArgumentMatchers.any(TextMessage.class));

            handler.handleTextMessage(session,
                    new TextMessage("{\"type\":\"ping\",\"data\":{\"t\":\"4\"}}"));
            var status = org.mockito.ArgumentCaptor.forClass(org.springframework.web.socket.CloseStatus.class);
            verify(session).close(status.capture());
            assertTrue(status.getValue().getCode() == 4003,
                    "only a burst beyond the allowance should be rate-limited");
        } finally {
            handler.stopSweeper();
        }
    }

    @Test
    void replenishesPingAllowanceForNormalHeartbeatIntervals() throws Exception {
        var handler = new SystemAvailabilityWebSocketHandler(new ObjectMapper());
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("health-refill-test");
        when(session.isOpen()).thenReturn(true);

        try {
            handler.afterConnectionEstablished(session);
            for (int i = 1; i <= 3; i++) {
                handler.handleTextMessage(session, new TextMessage(
                        "{\"type\":\"ping\",\"data\":{\"t\":\"" + i + "\"}}"));
            }
            Thread.sleep(1_100L); // Less than the configured 12-second heartbeat interval.
            handler.handleTextMessage(session,
                    new TextMessage("{\"type\":\"ping\",\"data\":{\"t\":\"normal-heartbeat\"}}"));

            verify(session, times(5)).sendMessage(org.mockito.ArgumentMatchers.any(TextMessage.class));
            verify(session, org.mockito.Mockito.never()).close(org.mockito.ArgumentMatchers.any());
        } finally {
            handler.stopSweeper();
        }
    }

    @Test
    void readyAndPongProveTheSpringSocketRoundTrip() throws Exception {
        var handler = new SystemAvailabilityWebSocketHandler(new ObjectMapper());
        var session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn("health-test");
        when(session.isOpen()).thenReturn(true);

        try {
            handler.afterConnectionEstablished(session);
            // Two immediate pings model a probe/visibility burst; neither should kill the socket.
            handler.handleTextMessage(session,
                    new TextMessage("{\"type\":\"ping\",\"data\":{\"t\":\"123\"}}"));
            handler.handleTextMessage(session,
                    new TextMessage("{\"type\":\"ping\",\"data\":{\"t\":\"124\"}}"));

            var captor = org.mockito.ArgumentCaptor.forClass(TextMessage.class);
            verify(session, times(3)).sendMessage(captor.capture());
            List<String> frames = captor.getAllValues().stream().map(TextMessage::getPayload).toList();
            assertTrue(frames.get(0).contains("\"type\":\"ready\""));
            assertTrue(frames.get(1).contains("\"type\":\"pong\""));
            assertTrue(frames.get(1).contains("\"t\":\"123\""));
            assertTrue(frames.get(2).contains("\"type\":\"pong\""));
            assertTrue(frames.get(2).contains("\"t\":\"124\""));
            verify(session, org.mockito.Mockito.never()).close(org.mockito.ArgumentMatchers.any());
        } finally {
            handler.stopSweeper();
        }
    }
}
