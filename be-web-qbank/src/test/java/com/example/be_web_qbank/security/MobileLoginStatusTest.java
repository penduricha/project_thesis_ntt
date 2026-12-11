package com.example.be_web_qbank.security;

import com.example.be_web_qbank.controller.mobile.AdminControllerMgmtMobile;
import com.example.be_web_qbank.dto.LoginOutcome;
import com.example.be_web_qbank.dto.MobileAdminLoginRequest;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class MobileLoginStatusTest {
    @Test
    void lockedIs429WithExistingBodyAndRetryAfter() {
        var login = mock(AdminLoginServiceImpl.class);
        when(login.loginMobile(any(), any(), any(), any(), any())).thenReturn(LoginOutcome.locked(37));
        var controller = new AdminControllerMgmtMobile(mock(AdminServiceImpl.class), login,
                mock(AdminTokenServiceImpl.class), mock(AuthSessionStore.class), mock(SessionLogoutService.class),
                mock(AdminJwtTokenProvider.class), mock(AuthenticationRateLimiter.class), new ClientIpResolver(""));
        var request = new MockHttpServletRequest();
        request.setRemoteAddr("peer");
        request.addHeader("User-Agent", "test");
        var body = new MobileAdminLoginRequest(1L, "test", null, "phone", "ANDROID");
        var response = controller.loginAdminMobile(body, request);
        assertEquals(429, response.getStatusCode().value());
        assertEquals("37", response.getHeaders().getFirst("Retry-After"));
        var result = (Map<?, ?>) response.getBody();
        assertEquals("LOCKED", ((Map<?, ?>) result.get("data")).get("code"));
    }
}
