package com.example.be_web_qbank.security;

import com.example.be_web_qbank.controller.web.AdminControllerMgmtWeb;
import com.example.be_web_qbank.dto.AdminLoginDTO;
import com.example.be_web_qbank.dto.LoginOutcome;
import com.example.be_web_qbank.enums.LoginStatus;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Duration;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Issue #22: {@code POST /auth/login}, {@code /auth/login/totp} và {@code /auth/logout} phải bị
 * chặn brute-force ở tầng controller, không chỉ nhờ bộ đếm bên trong {@code AdminLoginServiceImpl}.
 *
 * <p>Kiểm đúng ba điều issue yêu cầu: (1) {@code reserve()} chạy <em>trước</em>
 * {@code adminLoginService.login} để giới hạn cắt lưu lượng trước khi tốn bcrypt/TOTP;
 * (2) trả 429 kèm {@code Retry-After}; (3) khoá theo IP của request, không theo một bucket cố định.
 *
 * <p>Giới hạn: limiter ở đây là mock, nên chứng minh cách controller <em>dùng</em> limiter chứ không
 * chứng minh Lua script INCR/TTL đếm đúng dưới tải thật (muốn vậy cần Redis thật, xem
 * {@code AuthSessionRedisIntegrationTest}). {@code X-Qbank-Session-Protocol} không xuất hiện trong
 * các khoá này — nó chỉ là hint tương thích client, không phải yếu tố an toàn.
 */
class LoginRateLimitTest {

    private final AdminLoginServiceImpl login = mock(AdminLoginServiceImpl.class);
    private final AuthenticationRateLimiter limiter = mock(AuthenticationRateLimiter.class);
    private final SessionLogoutService logoutService = mock(SessionLogoutService.class);
    private final AdminControllerMgmtWeb controller = new AdminControllerMgmtWeb(
            mock(AdminServiceImpl.class), mock(AdminTokenServiceImpl.class), login,
            mock(AuthSessionStore.class), logoutService, limiter);
    private final AdminLoginDTO request = mock(AdminLoginDTO.class);
    private final HttpServletRequest http = mock(HttpServletRequest.class);

    @Test
    void exhaustedLoginBudgetReturns429BeforeAnyCredentialCheck() {
        when(http.getRemoteAddr()).thenReturn("203.0.113.9");
        when(limiter.reserve(eq("web-login"), anyString(), anyInt(), any(Duration.class)))
                .thenReturn(42L);

        var response = controller.loginAdmin(request, http);

        assertEquals(429, response.getStatusCode().value());
        assertEquals("42", response.getHeaders().getFirst("Retry-After"));
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals(Boolean.FALSE, body.get("success"));
        assertEquals("RATE_LIMITED", body.get("code"));
        assertTrue(String.valueOf(body.get("message")).length() > 0,
                "429 phải có thông điệp gửi được cho client, không rỗng");
        verify(login, never()).login(any(), any(), any());
    }

    @Test
    void loginLimitIsKeyedByClientIpWithAnExplicitBudget() {
        when(http.getRemoteAddr()).thenReturn("203.0.113.9");
        when(limiter.reserve(anyString(), anyString(), anyInt(), any(Duration.class))).thenReturn(0L);
        when(login.login(any(), any(), any())).thenReturn(LoginOutcome.of(LoginStatus.BAD_CREDENTIALS));

        var response = controller.loginAdmin(request, http);

        // Sai mật khẩu vẫn là 200 + success=false: hợp đồng response của web client giữ nguyên.
        assertEquals(200, response.getStatusCode().value());
        ArgumentCaptor<String> scope = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<Integer> limit = ArgumentCaptor.forClass(Integer.class);
        ArgumentCaptor<Duration> window = ArgumentCaptor.forClass(Duration.class);
        verify(limiter).reserve(scope.capture(), subject.capture(), limit.capture(), window.capture());
        assertEquals("web-login", scope.getValue());
        assertEquals("203.0.113.9", subject.getValue(),
                "khoá phải là IP để một client không đốt ngân sách đăng nhập của client khác");
        assertEquals(5, limit.getValue().intValue());
        assertEquals(Duration.ofMinutes(1), window.getValue());
        verify(login).login(any(), any(), any());
    }

    @Test
    void logoutHasItsOwnPerIpLimitAndStopsBeforeRevokingTokens() {
        when(http.getRemoteAddr()).thenReturn("203.0.113.10");
        when(limiter.reserve(eq("web-logout"), anyString(), anyInt(), any(Duration.class)))
                .thenReturn(7L);

        var response = controller.logoutAdmin(Map.of("accessToken", "opaque"), http);

        assertEquals(429, response.getStatusCode().value());
        assertEquals("7", response.getHeaders().getFirst("Retry-After"));
        verify(limiter).reserve(eq("web-logout"), eq("203.0.113.10"), eq(10), eq(Duration.ofMinutes(1)));
        // Bị chặn ở cổng thì chưa được đụng vào việc thu hồi session/token.
        verifyNoInteractions(logoutService);
    }
}
