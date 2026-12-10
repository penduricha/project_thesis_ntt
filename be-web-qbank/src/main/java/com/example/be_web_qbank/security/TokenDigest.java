package com.example.be_web_qbank.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Đại diện một chiều (SHA-256, 64 ký tự hex) của một JWT.
 *
 * <p>Redis chỉ đóng vai trò danh sách "token còn hiệu lực" để thu hồi phiên, nên nó
 * không cần — và không được — chứa credential gốc. Trước đây
 * {@code AdminAccessToken}/{@code AdminRefreshToken} lưu nguyên văn JWT có chữ ký hợp lệ:
 * ai đọc được Redis (lộ port, KEY/SCAN, file RDB, AOF, slow log, monitoring agent) là
 * cầm trong tay refresh token sống tới 7 ngày và chiếm phiên được ngay, không cần MariaDB.</p>
 *
 * <p>Lưu digest thay vào đó thì bản sao Redis chỉ dùng được để <em>so khớp</em>: muốn gửi
 * request vẫn phải có token gốc do client giữ. Đây là hàm băm, không phải mã hoá — không có
 * khoá giải mã.</p>
 *
 * <p>Cùng kiểu tính toán đã dùng cho {@code auth:refresh:consumed:*} trong
 * {@link com.example.be_web_qbank.service.redis.impl.AdminTokenServiceImpl}, nay gom về một chỗ.</p>
 */
public final class TokenDigest {

    private TokenDigest() {
    }

    /**
     * @param token JWT gốc mà client gửi lên (không bao giờ được lưu sau bước này)
     * @return 64 ký tự hex viết thường
     * @throws IllegalArgumentException nếu token null hoặc rỗng
     */
    public static String of(String token) {
        if (token == null || token.isEmpty()) {
            throw new IllegalArgumentException("Không tính digest cho token rỗng");
        }
        try {
            MessageDigest sha256 = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(sha256.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            // SHA-256 bắt buộc phải có trong mọi JVM (MessageDigest JavaDoc).
            throw new IllegalStateException("JVM không hỗ trợ SHA-256", e);
        }
    }
}
