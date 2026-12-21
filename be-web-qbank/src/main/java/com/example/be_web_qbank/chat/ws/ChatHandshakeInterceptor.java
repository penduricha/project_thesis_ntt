package com.example.be_web_qbank.chat.ws;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.WebSocketOriginValidator;
import com.example.be_web_qbank.chat.exception.ChatException;
import com.example.be_web_qbank.chat.service.WsTicketService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import com.example.be_web_qbank.chat.ChatProperties;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/**
 * Chạy TRƯỚC khi nâng cấp kết nối: kiểm tra Origin nếu browser gửi (client mobile gốc không gửi Origin), lấy vé bằng
 * GETDEL (dùng một lần), kiểm tra số kết nối của admin, gắn adminId vào thuộc tính phiên. Sai thì từ chối handshake.
 * WebSocket registration kiểm tra lại cùng allowlist khi có Origin trước khi chấp nhận handshake.
 */
@Slf4j
@Component
public class ChatHandshakeInterceptor implements HandshakeInterceptor {

    public static final String ATTR_ADMIN_ID = "chat.adminId";
    public static final String ATTR_IDENTITY = "chat.identity";
    public static final String ATTR_ACCESS_EXPIRES_AT = "chat.accessExpiresAt";

    private final WsTicketService ticketService;
    private final ChatSessionRegistry registry;
    private final ChatProperties properties;
    private final AuthSessionStore sessions;
    private final WebSocketOriginValidator originValidator;

    public ChatHandshakeInterceptor(WsTicketService ticketService, ChatSessionRegistry registry, ChatProperties properties,
                                    AuthSessionStore sessions, WebSocketOriginValidator originValidator) {
        this.ticketService = ticketService;
        this.registry = registry;
        this.properties = properties;
        this.sessions = sessions;
        this.originValidator = originValidator;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler,
                                   Map<String, Object> attributes) {
        if (!(request instanceof ServletServerHttpRequest servletRequest)) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
            return false;
        }
        HttpServletRequest http = servletRequest.getServletRequest();
        // Check browser Origins before GETDEL. Native mobile chat clients send no Origin header.
        String origin = http.getHeader("Origin");
        if (origin != null && !origin.isBlank() && !originValidator.isAllowed(origin)) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }
        String ticket = http.getParameter("ticket");

        Optional<WsTicketService.Ticket> ticketResult;
        try {
            ticketResult = ticketService.consume(ticket);
        } catch (ChatException e) {
            log.warn("Chat WS: từ chối bắt tay 503 (Redis không đọc được vé): {}", e.getMessage());
            response.setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
            return false;
        }
        if (ticketResult.isEmpty()) {
            log.info("Chat WS: từ chối bắt tay 401 (vé sai, đã dùng hoặc hết hạn), Origin={}",
                    http.getHeader("Origin"));
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        WsTicketService.Ticket ticketData = ticketResult.get();
        if (!ticketData.accessExpiresAt().isAfter(Instant.now())) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        AuthSessionStore.Identity auth = ticketData.identity();
        AuthSessionStore.State state = sessions.state(auth);
        if (state != AuthSessionStore.State.ACTIVE) {
            response.setStatusCode(state == AuthSessionStore.State.UNAVAILABLE ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.UNAUTHORIZED);
            return false;
        }
        if (registry.count(auth.adminId()) >= properties.getWs().getMaxConnectionsPerAdmin()) {
            log.info("Chat WS: từ chối bắt tay 429 (admin {} đã đủ {} kết nối)", auth.adminId(),
                    properties.getWs().getMaxConnectionsPerAdmin());
            response.setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
            return false;
        }
        attributes.put(ATTR_ADMIN_ID, auth.adminId());
        attributes.put(ATTR_IDENTITY, auth);
        attributes.put(ATTR_ACCESS_EXPIRES_AT, ticketData.accessExpiresAt());
        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        // Không cần làm gì.
    }
}
