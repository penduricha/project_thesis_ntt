package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.security.WebSocketOriginValidator;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Map;

/** The public liveness socket is browser-only; the WebSocket registration also checks the configured Origin allowlist. */
@Component
public class SystemAvailabilityHandshakeInterceptor implements HandshakeInterceptor {

    private final WebSocketOriginValidator originValidator;

    public SystemAvailabilityHandshakeInterceptor(WebSocketOriginValidator originValidator) {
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
        if (!originValidator.isAllowed(http.getHeader("Origin"))) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }
        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        // No state to release.
    }
}
