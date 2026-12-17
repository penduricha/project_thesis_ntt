package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.chat.service.WsTicketService;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.WebSocketOriginValidator;
import org.junit.jupiter.api.Test;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.socket.WebSocketHandler;

import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class TwoFaWebSocketHandshakeInterceptorTest {
    @Test
    void rejectsUnlistedOriginBeforeConsumingOneUseTicket() {
        ChatProperties properties = new ChatProperties();
        properties.getWs().setAllowedOriginPatterns(List.of("https://qbank.example"));
        WsTicketService tickets = mock(WsTicketService.class);
        TwoFaWebSocketRegistry registry = mock(TwoFaWebSocketRegistry.class);
        AuthSessionStore sessions = mock(AuthSessionStore.class);
        var interceptor = new TwoFaWebSocketHandshakeInterceptor(
                tickets, registry, properties, sessions, new WebSocketOriginValidator(properties));

        MockHttpServletRequest servletRequest = new MockHttpServletRequest(
                "GET", "/api/web/admin/2fa/events/ws");
        servletRequest.addHeader("Origin", "https://attacker.invalid");
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        boolean accepted = interceptor.beforeHandshake(
                new ServletServerHttpRequest(servletRequest),
                new ServletServerHttpResponse(servletResponse),
                mock(WebSocketHandler.class), new HashMap<>());

        assertFalse(accepted);
        assertEquals(403, servletResponse.getStatus());
        verifyNoInteractions(tickets, registry, sessions);
    }
}
