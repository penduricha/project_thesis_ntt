package com.example.be_web_qbank.security;

import com.example.be_web_qbank.controller.mobile.AdminControllerMgmtMobile;
import com.example.be_web_qbank.dto.LoginOutcome;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class MobileLoginStatusTest {
    @Test void lockedIs429WithExistingBodyAndRetryAfter() {
        var login = mock(AdminLoginServiceImpl.class);
        when(login.loginMobile(any(), any(), any(), any(), any())).thenReturn(LoginOutcome.locked(37));
        var controller = new AdminControllerMgmtMobile(mock(AdminServiceImpl.class), login,
                mock(AdminTokenServiceImpl.class), mock(AuthSessionStore.class), mock(SessionLogoutService.class),
                mock(AdminJwtTokenProvider.class), mock(AuthenticationRateLimiter.class));
        var request = new MockHttpServletRequest();
        request.setRemoteAddr("peer");
        request.addHeader("User-Agent", "test");
        var response = controller.loginAdminMobile(Map.of("adminId", 1, "password", "test", "deviceName", "phone", "platform", "ANDROID"), request);
        assertEquals(429, response.getStatusCode().value());
        assertEquals("37", response.getHeaders().getFirst("Retry-After"));
        var body = (Map<?, ?>) response.getBody();
        assertEquals("LOCKED", ((Map<?, ?>) body.get("data")).get("code"));
    }
}
