package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import com.example.be_web_qbank.service.redis.impl.TwoFaEventServiceImpl;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Luồng SSE tương thích cho client cũ. QBank Vue hiện dùng WebSocket ticket ở TwoFaWebSocketTicketController;
 * cả hai giao thức chỉ phát invalidation, client phải tải trạng thái chuẩn qua REST.
 */
@Slf4j
@RestController
@RequestMapping("/web/admin")
public class TwoFaEventControllerWeb {

    private final TwoFaEventServiceImpl eventService;
    private final AdminJwtTokenProvider adminJwtTokenProvider;
    private final AdminTokenServiceImpl adminTokenService;

    public TwoFaEventControllerWeb(TwoFaEventServiceImpl eventService,
                                   AdminJwtTokenProvider adminJwtTokenProvider,
                                   AdminTokenServiceImpl adminTokenService) {
        this.eventService = eventService;
        this.adminJwtTokenProvider = adminJwtTokenProvider;
        this.adminTokenService = adminTokenService;
    }

    // GET /api/web/admin/2fa/events     Header: Authorization: Bearer <accessToken>
    // Trình duyệt dùng fetch (không dùng EventSource vì EventSource không gắn được header Authorization).
    // Luồng text/event-stream: "ready" khi nối xong, "2fa-status" khi thay đổi.
    // Payload legacy chứa status; tùy chọn invalidation-only gửi {} sau khi nâng cấp client.
    // Client phải GET /2fa/status với phiên hợp lệ, không dựa vào dữ liệu SSE cũ.
    // 401 token sai (thân rỗng, vì produces là event-stream nên không trả JSON).
    @GetMapping(value = "/2fa/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> events(
            @RequestHeader(value = "Authorization", required = false) String authHeader) {

        AuthSessionStore.Identity identity = resolveIdentity(authHeader);
        if (identity == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        // Retain this access token only inside the stream validator, never in logs or events.
        // Each heartbeat/event checks expiry, token presence, session and account status.
        String token = authHeader.substring(7);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("X-Accel-Buffering", "no")
                .body(eventService.subscribe(identity.adminId(), () -> {
                    AuthSessionStore.Identity current = adminJwtTokenProvider.parseIdentity(token, "ACCESS");
                    return identity.equals(current) && adminTokenService.findAdminAccessTokenByJwtToken(token);
                }));
    }

    private AuthSessionStore.Identity resolveIdentity(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) return null;
        String token = authHeader.substring(7);
        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(token, "ACCESS");
        if (identity == null || identity.client() != AuthSessionStore.Client.WEB) return null;
        try {
            return adminTokenService.findAdminAccessTokenByJwtToken(token) ? identity : null;
        } catch (RuntimeException e) {
            // A store/account outage must not be mistaken for a revoked token.
            throw new org.springframework.web.server.ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "Authentication temporarily unavailable", e);
        }
    }
}
