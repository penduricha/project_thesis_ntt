package com.example.be_web_qbank.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.regex.Pattern;

/**
 * Kiểm tra chữ ký HMAC-SHA256 của request mobile ( Defence-in-depth cho login/logout/refresh).
 *
 * <p>Đối tượng bảo vệ: các endpoint {@code permitAll} của nhánh {@code /mobile/admin/auth/*} —
 * nơi chưa có access token nên {@link com.example.be_web_qbank.security.jwt.JwtAuthenticationFilter}
 * không thể chặn được gì, và một bản ghi lưu lượng (replay) là đủ để lặp lại một lần đăng nhập
 * hoặc làm tiêu hao rate-limit. Client ký: {@code METHOD|requestURI|timestamp|nonce|body}.</p>
 *
 * <p>Giới hạn thật lòng cần nói rõ trong đồ án: khoá HMAC nằm trong ứng dụng nên đây là
 * biện pháp <em>chống replay/chống giả mạo tình cờ</em>, KHÔNG phải xác thực thiết bị.
 * Chống được script gửi lại nguyên xi một request bắt được; không chống được attacker đã
 * dịch ngược app và tự ký request mới. Muốn chống sau cần Play Integrity / App Attest
 * (server verify) — xem {@code sql/README.md}, phần roadmap.</p>
 *
 * <p>Tắt theo mặc định ({@code app.mobile.signature.enabled=false}) để bật dần sau khi mọi
 * build app đã ký; bật mà thiếu khoá ngắn hơn 32 ký tự thì ứng dụng không khởi động.</p>
 */
public final class MobileRequestSignatureFilter extends OncePerRequestFilter {

    public static final String HEADER_TIMESTAMP = "X-Timestamp";
    public static final String HEADER_NONCE = "X-Nonce";
    public static final String HEADER_SIGNATURE = "X-Signature";

    private static final Pattern NONCE = Pattern.compile("^[0-9a-fA-F-]{16,64}$");
    private static final String ALGORITHM = "HmacSHA256";

    private final boolean enabled;
    private final String secret;
    private final int skewSeconds;
    private final int maxBodyBytes;
    private final String mobilePrefix;
    private final StringRedisTemplate redis;

    public MobileRequestSignatureFilter(boolean enabled, String secret, int skewSeconds,
                                        int maxBodyBytes, String mobilePrefix,
                                        StringRedisTemplate redis) {
        this.enabled = enabled;
        this.secret = secret == null ? "" : secret;
        this.skewSeconds = skewSeconds;
        this.maxBodyBytes = maxBodyBytes;
        this.mobilePrefix = mobilePrefix;
        this.redis = redis;
    }

    /** Chỉ ký các request có thân (mutating) trên nhánh mobile; GET không cần vì không có tác vụ. */
    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!enabled) return true;
        String method = request.getMethod();
        boolean mutating = "POST".equals(method) || "PUT".equals(method)
                || "PATCH".equals(method) || "DELETE".equals(method);
        if (!mutating) return true;
        String path = request.getServletPath();
        return path == null || !path.startsWith(mobilePrefix);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        byte[] body;
        try {
            body = readBounded(request);
        } catch (BodyTooLargeException e) {
            reject(response, HttpStatus.PAYLOAD_TOO_LARGE, "BODY_TOO_LARGE",
                    "Thân request vượt quá " + maxBodyBytes + " byte.");
            return;
        }

        String timestamp = request.getHeader(HEADER_TIMESTAMP);
        String nonce = request.getHeader(HEADER_NONCE);
        String signature = request.getHeader(HEADER_SIGNATURE);
        if (isBlank(timestamp) || isBlank(nonce) || isBlank(signature)) {
            reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_REQUIRED",
                    "Thiếu header chữ ký (X-Timestamp, X-Nonce, X-Signature).");
            return;
        }

        long epochMillis;
        try {
            epochMillis = Long.parseLong(timestamp.trim());
        } catch (NumberFormatException e) {
            reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_EXPIRED", "X-Timestamp không hợp lệ.");
            return;
        }
        long skew = Math.abs(Instant.now().toEpochMilli() - epochMillis) / 1000L;
        if (skew > skewSeconds) {
            reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_EXPIRED",
                    "Chênh lệch thời gian " + skew + "s vượt quá " + skewSeconds + "s.");
            return;
        }
        if (!NONCE.matcher(nonce).matches()) {
            reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_INVALID", "X-Nonce không đúng định dạng.");
            return;
        }

        // Claim nonce TRƯỚC khi so khoá: một nonce chỉ được dùng một lần, kể cả khi
        // attacker thử hai lần liên tiếp với cùng bộ chữ ký hợp lệ.
        if (redis == null) {
            // Bật signing mà không có Redis (slice test / cấu hình thiếu): thà còn hơn mất.
            reject(response, HttpStatus.SERVICE_UNAVAILABLE, "SIGNATURE_STORE_UNAVAILABLE",
                    "Redis anti-replay chưa được cấu hình.");
            return;
        }
        try {
            Boolean fresh = redis.opsForValue().setIfAbsent(
                    "auth:nonce:" + nonce, "1", Duration.ofSeconds(Math.max(60L, 2L * skewSeconds)));
            if (!Boolean.TRUE.equals(fresh)) {
                reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_REPLAY",
                        "Nonce này đã được sử dụng.");
                return;
            }
        } catch (RuntimeException e) {
            // Fail-closed: Redis chết thì không thể chống replay -> từ chối, không "cho qua cho tiện".
            reject(response, HttpStatus.SERVICE_UNAVAILABLE, "SIGNATURE_STORE_UNAVAILABLE",
                    "Không kiểm tra được anti-replay, vui lòng thử lại.");
            return;
        }

        String canonical = canonical(request.getMethod(), request.getRequestURI(), timestamp.trim(), nonce, body);
        byte[] expected = hmac(secret, canonical);
        byte[] provided = signature.trim().toLowerCase(java.util.Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expected, provided)) {
            reject(response, HttpStatus.UNAUTHORIZED, "SIGNATURE_INVALID", "Chữ ký không khớp.");
            return;
        }

        // Body đã bị đọc ở trên -> phải phát lại cho MVC/Jackson.
        chain.doFilter(new BufferedImportRequest(request, body), response);
    }

    /** Chuỗi ký — client Dart phải dựng đúng y hệt (kể cả dấu | và thứ tự). */
    static String canonical(String method, String uri, String timestamp, String nonce, byte[] body) {
        return method + "|" + uri + "|" + timestamp + "|" + nonce + "|" + new String(body, StandardCharsets.UTF_8);
    }

    static byte[] hmac(String key, String data) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8), ALGORITHM));
            return hex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.UTF_8);
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException("Không tính được HmacSHA256", e);
        }
    }

    private static String hex(byte[] bytes) {
        return HexFormat.of().formatHex(bytes);
    }

    private byte[] readBounded(HttpServletRequest request) throws IOException {
        InputStream in = request.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(64, Math.min(
                request.getContentLength() <= 0 ? 4096 : request.getContentLength(), 64 * 1024)));
        byte[] buffer = new byte[8192];
        long total = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            total += read;
            if (total > maxBodyBytes) throw new BodyTooLargeException();
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private void reject(HttpServletResponse response, HttpStatus status, String code, String message)
            throws IOException {
        // Response giống các endpoint mobile: client đọc body['code'] và body['message'].
        response.setStatus(status.value());
        // HttpHeaders.CONTENT_TYPE là TÊN header, không phải giá trị MIME — đặt nhầm ở đây
        // sẽ khiến client không parse được JSON.
        response.setContentType("application/json");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        if (status == HttpStatus.TOO_MANY_REQUESTS) {
            response.setHeader(HttpHeaders.RETRY_AFTER, "1");
        }
        response.getWriter().write("{\"success\":false,\"status\":" + status.value()
                + ",\"code\":\"" + code + "\",\"message\":\"" + message.replace("\"", "'") + "\",\"data\":null}");
    }

    /** Marker nội bộ, không log stack trace cho một request quá dài. */
    private static final class BodyTooLargeException extends RuntimeException {
        private BodyTooLargeException() {
            super("body too large", null, false, false);
        }
    }
}
