package com.example.be_web_qbank.chat;

import jakarta.annotation.PostConstruct;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Ánh xạ khối "chat:" trong application.yaml. Mọi con số của module chat nằm ở đây, không viết cứng trong mã.
 * Giá trị mặc định bên dưới khớp với bảng cấu hình ở tài liệu thiết kế (mục 13 và 14).
 */
@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "chat")
public class ChatProperties {

    /**
     * Origin hợp lệ: scheme http/https, host là nhãn DNS hoặc wildcard trái (*.example.com),
     * cổng tùy chọn (số hoặc *). Không nhận path/query/dấu cách — Spring chỉ so khớp origin,
     * một giá trị có path là dấu hiệu điền sai, để yên sẽ âm thầm không khớp bao giờ.
     */
    private static final java.util.regex.Pattern ORIGIN_PATTERN =
            java.util.regex.Pattern.compile("^https?://(?:\\*\\.)?[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*(?::(?:\\d{1,5}|\\*))?$");

    /**
     * Issue #28: chặn khởi động khi danh sách Origin không được cấu hình, và khi một phần tử
     * không phải origin hợp lệ. Mặc định cũ của {@link Ws#allowedOriginPatterns} là
     * {@code http://localhost:*} + {@code http://127.0.0.1:*} — tức là để trống thì vẫn "chạy được"
     * với localhost ở môi trường thật. Nay mặc định là rỗng nên thiếu cấu hình là fail-fast,
     * còn localhost muốn dùng phải khai báo tường minh (dev profile, deploy/docker-compose.yml).
     */
    @PostConstruct
    public void validate() {
        if (ws == null || ws.allowedOriginPatterns == null || ws.allowedOriginPatterns.isEmpty()) {
            throw new IllegalStateException(
                    "chat.ws.allowed-origin-patterns phải được cấu hình rõ ràng (ít nhất một origin). "
                            + "Không được để trống hoặc mặc định localhost — đặt biến môi trường "
                            + "CHAT_WS_ALLOWED_ORIGINS (xem deploy/.env.example).");
        }
        List<String> bad = new ArrayList<>();
        for (String value : ws.allowedOriginPatterns) {
            String v = value == null ? "" : value.trim();
            if (!ORIGIN_PATTERN.matcher(v).matches()) {
                bad.add(value);
                continue;
            }
            // Chỉ được cắt cổng ở authority (host[:cổng]); lastIndexOf(':') sẽ ăn luôn dấu ':'
            // của scheme ("https://host" -> "//host") khi origin không có cổng.
            String authority = v.replaceFirst("^https?://", "");
            int slash = authority.indexOf('/');
            if (slash >= 0) {
                authority = authority.substring(0, slash);
            }
            int colon = authority.lastIndexOf(':');
            // Shape regex đã chặn ':' trùng và buộc cổng là tối đa 5 chữ số -> parse an toàn.
            if (colon >= 0) {
                String port = authority.substring(colon + 1);
                if (!port.isEmpty() && port.charAt(0) != '*') {
                    int parsed = Integer.parseInt(port);
                    if (parsed == 0 || parsed > 65535) {
                        bad.add(value);
                    }
                }
            }
        }
        if (!bad.isEmpty()) {
            throw new IllegalStateException("chat.ws.allowed-origin-patterns chứa giá trị không phải"
                    + " origin hợp lệ (định dạng http(s)://host[:cổng], cho phép *.example.com): " + bad);
        }
    }

    private Ws ws = new Ws();
    private Message message = new Message();
    private Group group = new Group();
    private Page page = new Page();
    private Rate rate = new Rate();
    private Event event = new Event();

    @Getter
    @Setter
    public static class Ws {
        /**
         * Mẫu Origin được phép bắt tay WebSocket (hỗ trợ ký tự * ở cổng, ví dụ http://localhost:*). Ứng dụng mobile gốc
         * không gửi Origin nên luôn được qua. Flutter web khi chạy thử dùng cổng ngẫu nhiên nên cần mẫu, không liệt kê
         * từng cổng cố định. Môi trường thật: thêm đúng tên miền https của trang web admin vào đây.
         */
        // Không có giá trị mặc định: xem validate(). Mọi môi trường phải khai báo tường minh.
        private List<String> allowedOriginPatterns = new ArrayList<>();
        private int ticketTtlSeconds = 30;
        private int pingIntervalSeconds = 25;
        /** Đóng phiên nếu không thấy khung nào quá thời gian này (nhỏ hơn mốc 60 giây của Nginx). */
        private int idleTimeoutSeconds = 50;
        private int sweepIntervalMs = 10_000;
        private int maxConnectionsPerAdmin = 5;
        private int sendTimeLimitMs = 5_000;
        private int sendBufferBytes = 65_536;
        /** Khung client gửi lên (chỉ có ping) tối đa bấy nhiêu byte, quá thì đóng mã 4002. */
        private int maxClientFrameBytes = 1_024;
        /** Bộ đệm khung văn bản của container WebSocket (phải lớn hơn maxClientFrameBytes để khung quá khổ bị đóng mã 4002, không phải 1009). */
        private int containerTextBufferBytes = 4_096;
    }

    @Getter
    @Setter
    public static class Message {
        /** Độ dài tối đa của nội dung tin, đếm theo ký tự Unicode (code point). */
        private int maxLength = 2000;
    }

    @Getter
    @Setter
    public static class Group {
        /** Số thành viên tối thiểu của nhóm, gồm cả chủ nhóm. */
        private int minMembers = 3;
        /** Số thành viên tối đa của nhóm, gồm cả chủ nhóm. */
        private int maxMembers = 50;
        private int maxNameLength = 100;
    }

    @Getter
    @Setter
    public static class Page {
        private int defaultSize = 30;
        private int maxSize = 100;
    }

    @Getter
    @Setter
    public static class Rate {
        /** Gửi tin: tối đa "messages" tin trong mỗi "windowSeconds" giây. */
        private int messages = 20;
        private int windowSeconds = 10;
        /** Xin vé WebSocket: số lần mỗi phút. */
        private int ticketsPerMinute = 10;
        /** Tìm admin: số lần mỗi 10 giây. */
        private int searchesPer10Seconds = 20;
        /** Mở chat 1-1 hoặc tạo nhóm: số lần mỗi phút. */
        private int newConversationsPerMinute = 10;
    }

    @Getter
    @Setter
    public static class Event {
        /** Số luồng phát sự kiện WebSocket. Để 1 cho sự kiện của cùng một cuộc trò chuyện giữ đúng thứ tự commit. */
        private int threads = 1;
        private int queueCapacity = 2_000;
    }
}
