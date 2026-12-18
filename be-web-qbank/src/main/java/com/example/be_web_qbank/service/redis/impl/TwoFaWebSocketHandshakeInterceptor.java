package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.chat.exception.ChatException;
import com.example.be_web_qbank.chat.service.WsTicketService;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.WebSocketOriginValidator;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/** Validates and consumes the one-use WEB ticket before accepting a 2FA event socket. */
@Slf4j
@Component
public class TwoFaWebSocketHandshakeInterceptor implements HandshakeInterceptor {

    private final WsTicketService ticketService;
    private final TwoFaWebSocketRegistry registry;
    private final ChatProperties properties;
    private final AuthSessionStore sessions;
    private final WebSocketOriginValidator originValidator;

    public TwoFaWebSocketHandshakeInterceptor(WsTicketService ticketService,
                                               TwoFaWebSocketRegistry registry,
                                               ChatProperties properties,
                                               AuthSessionStore sessions,
                                               WebSocketOriginValidator originValidator) {
        this.ticketService = ticketService;
        this.registry = registry;
        this.properties = properties;
        this.sessions = sessions;
        this.originValidator = originValidator;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Map<String, Object> attributes) {
        if (!(request instanceof ServletServerHttpRequest servletRequest)) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
            return false;
        }
        HttpServletRequest http = servletRequest.getServletRequest();
        // Reject cross-origin or non-browser handshakes before consuming the one-use ticket.
        if (!originValidator.isAllowed(http.getHeader("Origin"))) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }
        Optional<WsTicketService.Ticket> ticketResult;
        try {
            ticketResult = ticketService.consume(http.getParameter("ticket"), WsTicketService.Audience.TWO_FA);
        } catch (ChatException e) {
            log.warn("2FA WS handshake denied: ticket store unavailable");
            response.setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
            return false;
        }
        if (ticketResult.isEmpty()) {
            log.info("2FA WS handshake denied: ticket invalid, expired or already used");
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }

        WsTicketService.Ticket ticket = ticketResult.get();
        AuthSessionStore.Identity identity = ticket.identity();
        if (identity.client() != AuthSessionStore.Client.WEB || !ticket.accessExpiresAt().isAfter(Instant.now())) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        AuthSessionStore.State state = sessions.state(identity);
        if (state != AuthSessionStore.State.ACTIVE) {
            response.setStatusCode(state == AuthSessionStore.State.UNAVAILABLE
                    ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.UNAUTHORIZED);
            return false;
        }
        if (registry.count(identity.adminId()) >= properties.getWs().getMaxConnectionsPerAdmin()) {
            response.setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
            return false;
        }

        attributes.put(TwoFaWebSocketHandler.ATTR_IDENTITY, identity);
        attributes.put(TwoFaWebSocketHandler.ATTR_ACCESS_EXPIRES_AT, ticket.accessExpiresAt());
        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        // No handshake-specific cleanup is needed; the one-use ticket was already consumed.
    }
}
