package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.chat.dto.WsTicketDto;
import com.example.be_web_qbank.chat.service.WsTicketService;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

/** Issues a short-lived, one-use ticket for the authenticated web client's 2FA status socket. */
@RestController
@RequestMapping("/web/admin/2fa/events")
public class TwoFaWebSocketTicketController {

    private final WsTicketService ticketService;
    private final AdminJwtTokenProvider tokenProvider;

    public TwoFaWebSocketTicketController(WsTicketService ticketService, AdminJwtTokenProvider tokenProvider) {
        this.ticketService = ticketService;
        this.tokenProvider = tokenProvider;
    }

    @PostMapping("/ws-ticket")
    public ResponseEntity<WsTicketDto> issue(
            Authentication authentication,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Long adminId)
                || !(authentication.getDetails() instanceof AuthSessionStore.Identity identity)
                || !adminId.equals(identity.adminId()) || identity.client() != AuthSessionStore.Client.WEB) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A valid web session is required.");
        }
        if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A valid web session is required.");
        }

        String accessToken = authorization.substring(7).trim();
        AuthSessionStore.Identity tokenIdentity = tokenProvider.parseIdentity(accessToken, "ACCESS");
        Instant accessExpiresAt = tokenProvider.accessTokenExpiresAt(accessToken);
        if (!identity.equals(tokenIdentity) || accessExpiresAt == null || !accessExpiresAt.isAfter(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "The web session has expired.");
        }
        WsTicketDto ticket = ticketService.issue(identity, accessExpiresAt, WsTicketService.Audience.TWO_FA);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ticket);
    }
}
