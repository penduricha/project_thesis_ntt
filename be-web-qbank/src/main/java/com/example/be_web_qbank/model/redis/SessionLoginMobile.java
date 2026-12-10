package com.example.be_web_qbank.model.redis;

import lombok.*;
import java.io.Serial;
import java.io.Serializable;
import java.time.Instant;

/**
 * Metadata của phiên mobile (thiết bị / platform / ip / mốc thời gian).
 *
 * KHÔNG phải một Redis entity: không có repository nào lưu nó bằng Spring Data.
 * AuthSessionStore.open() serialize thành JSON và ghi thẳng vào key
 * auth:mobile:{adminId} (giá trị phiên) và auth:mobile-info:{adminId} qua Lua script,
 * TTL lấy từ AuthSessionStore.TTL (7 ngày = đời refresh token). Vì vậy không gắn
 * @RedisHash/@Id ở đây — để annotation TTL ở class chỉ tổ hiểu nhầm "Redis tự hết hạn
 * theo giá trị này".
 *
 * Dùng adminId làm khoá: mỗi tài khoản tối đa 1 phiên mobile, đăng nhập lại không tạo
 * bản ghi thứ hai. lastSeenAt ghi ở đây, định kỳ (hoặc khi đăng xuất) mới hạ xuống
 * ntt_mobile_devices.last_seen_at.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class SessionLoginMobile implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    private Long adminId;

    // Do app gửi lên khi đăng nhập (không bắt buộc), dùng để hiển thị cảnh báo.
    private String deviceName;

    private String platform;

    private String ip;

    private Instant createdAt;

    private Instant lastSeenAt;
}