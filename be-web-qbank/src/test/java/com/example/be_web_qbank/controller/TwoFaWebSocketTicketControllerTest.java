package com.example.be_web_qbank.controller;

import com.example.be_web_qbank.chat.dto.WsTicketDto;
import com.example.be_web_qbank.chat.service.WsTicketService;
import com.example.be_web_qbank.controller.web.TwoFaWebSocketTicketController;
import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class TwoFaWebSocketTicketControllerTest {
    @Test
    void issuesNoStoreTicketOnlyForTheAuthenticatedWebIdentity() {
        var identity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.WEB, "00000000-0000-4000-8000-000000000007");
        var authentication = new UsernamePasswordAuthenticationToken(7L, null, AuthorityUtils.NO_AUTHORITIES);
        authentication.setDetails(identity);
        var tokenProvider = mock(AdminJwtTokenProvider.class);
        var ticketService = mock(WsTicketService.class);
        var expiry = Instant.now().plusSeconds(60);
        when(tokenProvider.parseIdentity("access", "ACCESS")).thenReturn(identity);
        when(tokenProvider.accessTokenExpiresAt("access")).thenReturn(expiry);
        when(ticketService.issue(identity, expiry, WsTicketService.Audience.TWO_FA))
                .thenReturn(new WsTicketDto("one-use-ticket", 30));
        var controller = new TwoFaWebSocketTicketController(ticketService, tokenProvider);

        var response = controller.issue(authentication, "Bearer access");

        assertEquals(200, response.getStatusCode().value());
        assertEquals("no-store", response.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("one-use-ticket", response.getBody().ticket());
        verify(ticketService).issue(identity, expiry, WsTicketService.Audience.TWO_FA);
    }

    @Test
    void refusesMobileIdentityForWebTwoFaSocket() {
        var mobileIdentity = new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.MOBILE, "00000000-0000-4000-8000-000000000007");
        var authentication = new UsernamePasswordAuthenticationToken(7L, null, AuthorityUtils.NO_AUTHORITIES);
        authentication.setDetails(mobileIdentity);
        var ticketService = mock(WsTicketService.class);
        var controller = new TwoFaWebSocketTicketController(ticketService, mock(AdminJwtTokenProvider.class));

        assertThrows(ResponseStatusException.class,
                () -> controller.issue(authentication, "Bearer mobile-token"));
        verifyNoInteractions(ticketService);
    }
}
