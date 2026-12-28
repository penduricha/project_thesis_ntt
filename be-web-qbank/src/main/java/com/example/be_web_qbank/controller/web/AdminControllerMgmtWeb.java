package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.security.AuthenticationRateLimiter;
import com.example.be_web_qbank.security.ClientIpResolver;
import com.example.be_web_qbank.security.SessionLogoutService;
import com.example.be_web_qbank.security.WebRefreshCookie;
import com.example.be_web_qbank.dto.AdminLoginDTO;
import com.example.be_web_qbank.dto.LoginOutcome;
import com.example.be_web_qbank.enums.LoginStatus;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@RestController
@RequestMapping("/web/admin")
public class AdminControllerMgmtWeb {

    private final AdminServiceImpl adminService;

    private final AdminTokenServiceImpl adminTokenService;

    private final AdminLoginServiceImpl adminLoginService;
    private final AuthSessionStore sessions;
    private final SessionLogoutService logoutService;
    private final AuthenticationRateLimiter rateLimiter;
    private final ClientIpResolver clientIpResolver;
    private final WebRefreshCookie webRefreshCookie;

    @Value("${app.auth.cookie-web-required:false}")
    private boolean cookieWebRequired;

    @Autowired
    private AdminJwtTokenProvider adminJwtTokenProvider;


    public AdminControllerMgmtWeb(AdminServiceImpl adminService, AdminTokenServiceImpl adminTokenService,
                                  AdminLoginServiceImpl adminLoginService, AuthSessionStore sessions,
                                  SessionLogoutService logoutService, AuthenticationRateLimiter rateLimiter,
                                  ClientIpResolver clientIpResolver, WebRefreshCookie webRefreshCookie) {
        this.adminService = adminService;
        this.adminTokenService = adminTokenService;
        this.adminLoginService = adminLoginService;
        this.sessions = sessions;
        this.logoutService = logoutService;
        this.rateLimiter = rateLimiter;
        this.clientIpResolver = clientIpResolver;
        this.webRefreshCookie = webRefreshCookie;
    }

    @PostMapping("/auth/logout")
    public ResponseEntity<?> logoutAdmin(@RequestBody Map<String, Object> adminRequestLogout,
                                         HttpServletRequest http, HttpServletResponse response) {

        String remoteAddr = clientIpResolver.resolve(http);
        long wait = rateLimiter.reserve("web-logout", remoteAddr == null ? "unknown" : remoteAddr, 10, Duration.ofMinutes(1));
        if (wait > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(wait))
                    .body(Map.of("status", HttpStatus.TOO_MANY_REQUESTS.value(),
                            "message", "Quá nhiều yêu cầu đăng xuất. Vui lòng thử lại sau."));
        }

        String accessToken = toNonBlank(adminRequestLogout.get("accessToken"));
        boolean cookieMode = webRefreshCookie.isCookieProtocol(http) || webRefreshCookie.hasCookie(http);
        String refreshToken = cookieMode
                ? webRefreshCookie.read(http)
                : toNonBlank(adminRequestLogout.get("refreshToken"));

        Map<String, Object> responseReturn = new HashMap<>();

        // Khớp bản mobile: thiếu cả hai token -> 400, không phải 401 như trước.
        if (accessToken == null && refreshToken == null) {
            responseReturn.put("status", HttpStatus.BAD_REQUEST.value());
            responseReturn.put("message", "Missing access token and refresh token.");
            return ResponseEntity.badRequest().body(responseReturn);
        }

        try {
            if (!logoutService.logout(accessToken, refreshToken, AuthSessionStore.Client.WEB)) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("status", 401, "message", "Session is invalid or ended."));
            }
        } catch (Exception e) {
            log.error("Exception logout web: {}", e.getMessage());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("status", 503, "message", "Cannot revoke session."));
        }

        if (cookieMode) webRefreshCookie.clear(response);
        responseReturn.put("status", HttpStatus.OK.value());
        responseReturn.put("message", "Log out successfully.");
        return ResponseEntity.ok(responseReturn);
    }

    private static String toNonBlank(Object value) {
        if (value instanceof String text) {
            String trimmed = text.trim();
            return trimmed.isEmpty() ? null : trimmed;
        }
        return null;
    }

    // POST-only keeps bearer credentials out of URL-based logging and cache semantics.
    @PostMapping("/auth/login/auto/access-token")
    public ResponseEntity<?> loginAdminAutoBySendAccessToken(
            @RequestHeader(value = "Authorization", required = false) String authHeader) throws RuntimeException {

        // 1. Kiểm tra sự tồn tại & định dạng của Header Authorization
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            Map<String, Object> responseError = new HashMap<>();
            responseError.put("success", false);
            responseError.put("message", "Wrong format Header Authorization (Bearer <token>).");
            responseError.put("data", null);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(responseError);
        }

        // 2. Lấy Token ra khỏi chuỗi "Bearer "
        String jwtToken = authHeader.substring(7);

        // 3. Verify chữ ký, hạn sử dụng và token_type == ACCESS
        if (!adminJwtTokenProvider.validateAccessToken(jwtToken)) {
            Map<String, Object> responseInvalid = new HashMap<>();
            responseInvalid.put("success", false);
            responseInvalid.put("message", "Token is invalid or expired.");
            responseInvalid.put("data", null);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(responseInvalid);
        }

        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "ACCESS");
        boolean isTokenExist = identity != null && identity.client() == AuthSessionStore.Client.WEB
                && adminTokenService.findAdminAccessTokenByJwtToken(jwtToken);
        if (!isTokenExist) {
            Map<String, Object> responseNotFound = new HashMap<>();
            responseNotFound.put("success", false);
            responseNotFound.put("message", "Token is unexisted or revoked in Redis.");
            responseNotFound.put("data", null);
            // Trả về 401 Unauthorized khi token không tìm thấy trong Redis
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(responseNotFound);
        }

        // 5. Trích xuất adminId từ Token hợp lệ
        Long adminId = adminJwtTokenProvider.getAdminIdFromToken(jwtToken);

        // 6. Trả về Response thành công (HTTP 200 OK)
        Map<String, Object> responseSuccess = new HashMap<>();
        responseSuccess.put("success", true);
        responseSuccess.put("message", "Auto login successfully.");
        responseSuccess.put("data", Map.of("adminId", adminId));

        return ResponseEntity.ok(responseSuccess);
    }

    // POST-only: rotating a refresh token mutates session state and must not be a GET.
    // Idempotency-Key lets a client recover the exact pair if the first response is lost.
    @PostMapping("/auth/login/auto/refresh-token")
    public ResponseEntity<?> loginAdminAutoBySendRefreshToken(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestHeader(value = "Idempotency-Key", required = false) String requestId,
            HttpServletRequest request,
            HttpServletResponse response) throws RuntimeException {

        String cookieToken = webRefreshCookie.read(request);
        boolean cookieMode = authHeader == null && webRefreshCookie.isCookieProtocol(request) && cookieToken != null;
        String jwtToken;
        if (cookieMode) {
            jwtToken = cookieToken;
        } else if (authHeader != null && authHeader.startsWith("Bearer ")) {
            jwtToken = authHeader.substring(7);
        } else {
            if (webRefreshCookie.isCookieProtocol(request)) webRefreshCookie.clear(response);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                    "success", false, "message", "Refresh credential is missing.", "data", Map.of()));
        }
        if (cookieMode && requestId == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false, "message", "Cookie refresh requires an Idempotency-Key.", "data", Map.of()));
        }
        if (requestId != null && !AdminTokenServiceImpl.isValidRefreshIdempotencyKey(requestId)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false, "message", "Invalid refresh Idempotency-Key.", "data", Map.of()));
        }
        if (!adminJwtTokenProvider.validateRefreshToken(jwtToken)) {
            return unauthorizedRefresh(response, cookieMode, "Token is invalid or expired.");
        }

        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "REFRESH");
        if (identity == null || identity.client() != AuthSessionStore.Client.WEB) {
            return unauthorizedRefresh(response, cookieMode, "Token is unexisted or revoked in Redis.");
        }

        if (requestId != null) {
            AdminTokenServiceImpl.RefreshReplay replay =
                    adminTokenService.findRefreshReplay(jwtToken, requestId, AuthSessionStore.Client.WEB);
            if (replay != null) {
                if (!sessions.touch(identity)) {
                    return unauthorizedRefresh(response, cookieMode, "Web session is unexisted or ended.");
                }
                return cookieMode
                        ? cookieRefreshResponse(replay.adminId(), replay.accessToken(), replay.refreshToken(), response)
                        : refreshReplayResponse(replay);
            }
        }

        if (!adminTokenService.findAdminRefreshTokenByJwtToken(jwtToken)) {
            if (requestId != null && adminTokenService.isRefreshRotationPending(
                    jwtToken, requestId, AuthSessionStore.Client.WEB)) return refreshPendingResponse();
            return unauthorizedRefresh(response, cookieMode, "Token is unexisted or revoked in Redis.");
        }

        if (!sessions.touch(identity)) {
            return unauthorizedRefresh(response, cookieMode, "Web session is unexisted or ended.");
        }
        boolean removed = requestId == null
                ? adminTokenService.removeAdminRefreshTokenByJwtToken(jwtToken)
                : adminTokenService.removeAdminRefreshTokenByJwtToken(jwtToken, requestId);
        if (!removed) {
            if (requestId != null) {
                AdminTokenServiceImpl.RefreshReplay replay =
                        adminTokenService.findRefreshReplay(jwtToken, requestId, AuthSessionStore.Client.WEB);
                if (replay != null && sessions.touch(identity)) {
                    return cookieMode
                            ? cookieRefreshResponse(replay.adminId(), replay.accessToken(), replay.refreshToken(), response)
                            : refreshReplayResponse(replay);
                }
                if (adminTokenService.isRefreshRotationPending(
                        jwtToken, requestId, AuthSessionStore.Client.WEB)) return refreshPendingResponse();
            }
            return unauthorizedRefresh(response, cookieMode, "Can't remove old refresh token.");
        }

        Map<String, Object> tokenNew = adminTokenService.createTokenAdmin(identity);
        if (tokenNew == null || tokenNew.isEmpty()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                    "success", false, "message", "Can't create new tokens; refresh state is uncertain.", "data", Map.of()));
        }
        if (requestId != null) {
            Object access = tokenNew.get("accessToken");
            Object refresh = tokenNew.get("refreshToken");
            if (!(access instanceof String accessToken) || !(refresh instanceof String refreshToken)) {
                return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                        "success", false, "message", "Refresh response is unavailable; retry with the same Idempotency-Key.", "data", Map.of()));
            }
            try {
                adminTokenService.storeRefreshReplay(jwtToken, requestId, identity, accessToken, refreshToken);
            } catch (RuntimeException e) {
                log.warn("Cannot persist idempotent web refresh response; client may retry with the same request ID.");
                return refreshPendingResponse();
            }
        }

        if (cookieMode) {
            return cookieRefreshResponse(identity.adminId(),
                    (String) tokenNew.get("accessToken"), (String) tokenNew.get("refreshToken"), response);
        }
        Map<String, Object> responseSuccess = new HashMap<>();
        responseSuccess.put("success", true);
        responseSuccess.put("message", "Auto login successfully.");
        responseSuccess.put("data", tokenNew);
        return ResponseEntity.ok(responseSuccess);
    }

    private ResponseEntity<?> cookieRefreshResponse(Long adminId, String accessToken, String refreshToken,
                                                    HttpServletResponse response) {
        webRefreshCookie.set(response, refreshToken);
        return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Auto login successfully.",
                "data", Map.of("adminId", adminId, "accessToken", accessToken, "cookieSession", true)));
    }

    private ResponseEntity<?> unauthorizedRefresh(HttpServletResponse response, boolean cookieMode, String message) {
        if (cookieMode) webRefreshCookie.clear(response);
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                "success", false, "message", message, "data", Map.of()));
    }

    private ResponseEntity<?> refreshReplayResponse(AdminTokenServiceImpl.RefreshReplay replay) {
        Map<String, Object> data = new HashMap<>();
        data.put("adminId", replay.adminId());
        data.put("accessToken", replay.accessToken());
        data.put("refreshToken", replay.refreshToken());
        Map<String, Object> body = new HashMap<>();
        body.put("success", true);
        body.put("message", "Auto login successfully.");
        body.put("data", data);
        return ResponseEntity.ok(body);
    }

    private ResponseEntity<?> refreshPendingResponse() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .header(HttpHeaders.RETRY_AFTER, "1")
                .body(Map.of("success", false, "message",
                        "Refresh rotation is still being committed; retry with the same Idempotency-Key.", "data", Map.of()));
    }

    @GetMapping("/information/basic")
    public ResponseEntity<?> getAdminInformationBasic(@RequestParam(required = false) Long adminId) throws RuntimeException {
        Long authAdminId = resolveAuthenticatedAdminId();
        if (authAdminId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("status", HttpStatus.UNAUTHORIZED.value(), "message", "Unauthorized", "data", Map.of()));
        }
        if (adminId != null && !adminId.equals(authAdminId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("status", HttpStatus.FORBIDDEN.value(), "message", "Forbidden", "data", Map.of()));
        }

        Map<String, Object> responseHttp = new HashMap<>();
        Map<String, Object> responseData = adminService.getAdminInfo(authAdminId);

        responseHttp.put("status", HttpStatus.OK.value());

        if (responseData.isEmpty()) {
            responseHttp.put("message", "Admin not found.");
        } else {
            responseHttp.put("message", "Admin found successfully.");
        }
        responseHttp.put("data", responseData);
        return ResponseEntity.status(HttpStatus.OK).body(responseHttp);
    }

    @GetMapping("/information/detail")
    public ResponseEntity<?> getAdminInformationDetail(@RequestParam(required = false) Long adminId) throws RuntimeException {
        Long authAdminId = resolveAuthenticatedAdminId();
        if (authAdminId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("status", HttpStatus.UNAUTHORIZED.value(), "message", "Unauthorized", "data", Map.of()));
        }
        if (adminId != null && !adminId.equals(authAdminId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("status", HttpStatus.FORBIDDEN.value(), "message", "Forbidden", "data", Map.of()));
        }

        Map<String, Object> responseHttp = new HashMap<>();
        Map<String, Object> responseData = adminService.getAdminDetailInformation(authAdminId);

        responseHttp.put("status", HttpStatus.OK.value());

        if (responseData.isEmpty()) {
            responseHttp.put("message", "Admin not found.");
        } else {
            responseHttp.put("message", "Admin found successfully.");
        }
        responseHttp.put("data", responseData);
        return ResponseEntity.status(HttpStatus.OK).body(responseHttp);
    }

    private Long resolveAuthenticatedAdminId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) {
            return id;
        }
        return null;
    }

    // Đăng nhập 1 request: adminId + password + totpCode (totpCode có thể trống).
    //  - Chưa bật 2FA                -> totpCode để trống vẫn success=true kèm token
    //  - Đã bật 2FA, thiếu mã        -> success=false, data.code="TOTP_REQUIRED"
    //  - Đã bật 2FA, mã sai/hết hạn  -> success=false, data.code="TOTP_INVALID"
    //  - Nhập sai quá nhiều lần      -> success=false, data.code="LOCKED", data.retryAfterSeconds
    @PostMapping({"/auth/login", "/auth/login/totp"}) // /auth/login/totp giữ lại cho client cũ
    public ResponseEntity<?> loginAdmin(@Valid @RequestBody AdminLoginDTO req, HttpServletRequest http,
                                        HttpServletResponse response) {
        String remoteAddr = clientIpResolver.resolve(http);
        long wait = rateLimiter.reserve("web-login", remoteAddr == null ? "unknown" : remoteAddr, 5, Duration.ofMinutes(1));
        if (wait > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(wait))
                    .body(Map.of("success", false, "code", "RATE_LIMITED",
                            "message", "Quá nhiều lần đăng nhập. Vui lòng thử lại sau."));
        }

        // The protocol header is not authority; the cookie-only gate prevents
        // stale clients from receiving refresh JWTs in JavaScript-readable JSON.
        // Credentials, TOTP and server-side token/session checks remain mandatory.
        String webProtocol = http.getHeader(WebRefreshCookie.PROTOCOL_HEADER);
        if (cookieWebRequired && !WebRefreshCookie.COOKIE_PROTOCOL.equals(webProtocol)) {
            return ResponseEntity.status(HttpStatus.UPGRADE_REQUIRED)
                    .body(Map.of("success", false, "code", "WEB_CLIENT_UPGRADE_REQUIRED", "message", "Update the web client to cookie-based sign-in."));
        }
        LoginOutcome outcome = adminLoginService.login(req, remoteAddr, http.getHeader("User-Agent"));
        if (outcome.status() == LoginStatus.LOCKED) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header("Retry-After", String.valueOf(Math.max(1, outcome.retryAfterSeconds())))
                    .body(buildLoginResponse(outcome, req.getAdminId()));
        }
        if (WebRefreshCookie.COOKIE_PROTOCOL.equals(webProtocol) && outcome.status() == LoginStatus.OK) {
            webRefreshCookie.set(response, outcome.refreshToken());
            return ResponseEntity.ok(buildCookieLoginResponse(outcome, req.getAdminId()));
        }
        return ResponseEntity.ok(buildLoginResponse(outcome, req.getAdminId()));
    }

    private Map<String, Object> buildCookieLoginResponse(LoginOutcome outcome, Long adminId) {
        return Map.of(
                "success", true,
                "message", "Đăng nhập thành công",
                "data", Map.of(
                        "adminId", adminId,
                        "accessToken", outcome.accessToken(),
                        "cookieSession", true));
    }

    private Map<String, Object> buildLoginResponse(LoginOutcome outcome, Long adminId) {
        Map<String, Object> body = new HashMap<>();
        switch (outcome.status()) {
            case OK -> {
                body.put("success", true);
                body.put("message", "Đăng nhập thành công");
                body.put("data", Map.of(
                        "adminId", adminId,
                        "accessToken", outcome.accessToken(),
                        "refreshToken", outcome.refreshToken()));
            }
            case TOTP_REQUIRED -> {
                body.put("success", false);
                body.put("message", "Tài khoản đã bật xác thực 2 lớp, cần mã 6 số.");
                body.put("data", Map.of("code", "TOTP_REQUIRED"));
            }
            case TOTP_INVALID -> {
                body.put("success", false);
                body.put("message", "Mã xác thực không đúng hoặc đã hết hạn.");
                body.put("data", Map.of("code", "TOTP_INVALID"));
            }
            case LOCKED -> {
                body.put("success", false);
                // Câu chữ không nói "mã" vì khoá có thể do sai MẬT KHẨU (bộ đếm mật khẩu) chứ không
                // chỉ do sai mã TOTP — nói sai lý do sẽ khiến người dùng đi tìm lỗi ở ô mã.
                body.put("message", "Quá nhiều lần thử. Vui lòng thử lại sau.");
                body.put("data", Map.of("code", "LOCKED", "retryAfterSeconds", outcome.retryAfterSeconds()));
            }
            default -> { // BAD_CREDENTIALS
                body.put("success", false);
                body.put("message", "Mã quản trị viên hoặc mật khẩu không chính xác");
                body.put("data", null);
            }
        }
        return body;
    }
}
