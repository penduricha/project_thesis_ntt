package com.example.be_web_qbank.chat.controller;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.chat.exception.ChatException;
import com.example.be_web_qbank.chat.dto.WsTicketDto;
import com.example.be_web_qbank.chat.service.WsTicketService;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

/** Endpoint 1: obtain a one-use ticket using a valid mobile ACCESS token. */
@RestController
@RequestMapping("/mobile/chat")
public class ChatWsTicketController {

    private final WsTicketService ticketService;
    private final AdminJwtTokenProvider tokenProvider;

    public ChatWsTicketController(WsTicketService ticketService, AdminJwtTokenProvider tokenProvider) {
        this.ticketService = ticketService;
        this.tokenProvider = tokenProvider;
    }

    @PostMapping("/ws-ticket")
    public WsTicketDto issue(Authentication authentication,
                             @RequestHeader(HttpHeaders.AUTHORIZATION) String authHeader) {
        CurrentAdmin.id(authentication);
        if (!(authentication.getDetails() instanceof AuthSessionStore.Identity identity)) {
            throw new ChatException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Phiên không hợp lệ.");
        }
        if (authHeader == null || !authHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new ChatException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Phiên không hợp lệ.");
        }
        Instant accessExpiresAt = tokenProvider.accessTokenExpiresAt(authHeader.substring(7).trim());
        if (accessExpiresAt == null) {
            throw new ChatException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Phiên không hợp lệ.");
        }
        return ticketService.issue(identity, accessExpiresAt);
    }
}
