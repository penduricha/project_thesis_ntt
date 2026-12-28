package com.example.be_web_qbank.security;

import com.example.be_web_qbank.controller.web.AdminControllerMgmtWeb;
import com.example.be_web_qbank.dto.AdminLoginDTO;
import com.example.be_web_qbank.dto.LoginOutcome;
import com.example.be_web_qbank.enums.LoginStatus;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class WebClientRolloutTest {
    @Test
    void lockoutReturns429AndRetryAfterWithExistingBody() {
        AdminLoginServiceImpl login = mock(AdminLoginServiceImpl.class);
        var controller = new AdminControllerMgmtWeb(mock(AdminServiceImpl.class), mock(AdminTokenServiceImpl.class),
                login, mock(AuthSessionStore.class), mock(SessionLogoutService.class),
                mock(AuthenticationRateLimiter.class), new ClientIpResolver(""), new WebRefreshCookie(false, "/api"));
        var request = mock(AdminLoginDTO.class);
        var http = mock(HttpServletRequest.class);
        var servletResponse = mock(HttpServletResponse.class);
        when(http.getRemoteAddr()).thenReturn("peer");
        when(login.login(any(), any(), any())).thenReturn(LoginOutcome.locked(37));
        var response = controller.loginAdmin(request, http, servletResponse);
        assertEquals(429, response.getStatusCode().value());
        assertEquals("37", response.getHeaders().getFirst("Retry-After"));
        var body = (java.util.Map<?, ?>) response.getBody();
        var data = (java.util.Map<?, ?>) body.get("data");
        assertEquals("LOCKED", data.get("code"));
        assertEquals(37L, data.get("retryAfterSeconds"));
    }

    @Test
    void cookieOnlyGateRejectsLegacyLoginAndKeepsCredentialChecks() {
        AdminLoginServiceImpl login = mock(AdminLoginServiceImpl.class);
        AdminControllerMgmtWeb controller = new AdminControllerMgmtWeb(mock(AdminServiceImpl.class),
                mock(AdminTokenServiceImpl.class), login, mock(AuthSessionStore.class), mock(SessionLogoutService.class),
                mock(AuthenticationRateLimiter.class), new ClientIpResolver(""), new WebRefreshCookie(false, "/api"));
        AdminLoginDTO request = mock(AdminLoginDTO.class);
        HttpServletRequest http = mock(HttpServletRequest.class);
        HttpServletResponse servletResponse = mock(HttpServletResponse.class);
        when(http.getRemoteAddr()).thenReturn("127.0.0.1");
        when(login.login(any(), any(), any())).thenReturn(LoginOutcome.of(LoginStatus.BAD_CREDENTIALS));
        // The source default stays compatible until a coordinated rollout explicitly opts in.
        assertEquals(200, controller.loginAdmin(request, http, servletResponse).getStatusCode().value());
        verify(login, times(1)).login(any(), any(), any());

        ReflectionTestUtils.setField(controller, "cookieWebRequired", true);
        assertEquals(426, controller.loginAdmin(request, http, servletResponse).getStatusCode().value());
        verify(login, times(1)).login(any(), any(), any());

        when(http.getHeader("X-Qbank-Session-Protocol")).thenReturn("cookie-v1");
        assertEquals(200, controller.loginAdmin(request, http, servletResponse).getStatusCode().value());
        verify(login, times(2)).login(any(), any(), any());
        // The marker permits the cookie contract only; it does not authenticate the account.
    }
}
