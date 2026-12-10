package com.example.be_web_qbank.security;

import com.example.be_web_qbank.chat.ChatProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Issue #28 (be-web-admin security review): Origin của WebSocket không được mặc định localhost.
 *
 * <p>Trước bản vá này {@code ChatProperties.Ws.allowedOriginPatterns} khởi tạo bằng
 * {@code ["http://localhost:*", "http://127.0.0.1:*"]}. Hệ quả: {@code @PostConstruct validate()}
 * chỉ checks "danh sách rỗng" nên không bao giờ kích hoạt với cấu hình thiếu — một bản deploy
 * quên {@code CHAT_WS_ALLOWED_ORIGINS} vẫn bật lên với localhost được coi là hợp lệ. Test này
 * khoá cả ba hành vi: mặc định rỗng -> fail-fast; khai báo tường minh vẫn chạy; giá trị méo bị chặn.
 *
 * <p>Phạm vi: đây là kiểm tra <em>chính sách cấu hình</em>, không phải kiểm tra bắt tay WebSocket
 * thật (việc đó cần server đang chạy; {@code WsTicketService.consume} vẫn là lớp bảo vệ chính).
 */
class ChatOriginPolicyTest {

    private ChatProperties withOrigins(String... origins) {
        ChatProperties properties = new ChatProperties();
        properties.getWs().setAllowedOriginPatterns(List.of(origins));
        return properties;
    }

    @Test
    void emptyConfigurationFailsFastInsteadOfSilentlyAllowingLocalhost() {
        ChatProperties properties = new ChatProperties();
        // Không còn giá trị mặc định nào được nhúng trong code.
        assertTrue(properties.getWs().getAllowedOriginPatterns().isEmpty(),
                "mặc định phải rỗng, đọc được: " + properties.getWs().getAllowedOriginPatterns());
        IllegalStateException failure =
                assertThrows(IllegalStateException.class, properties::validate);
        assertTrue(failure.getMessage().contains("CHAT_WS_ALLOWED_ORIGINS"),
                "thông báo phải chỉ đúng biến môi trường cần đặt: " + failure.getMessage());
    }

    @Test
    void localhostIsStillUsableWhenDeclaredExplicitly() {
        // Dev/compose cần localhost thì khai báo, không dựa vào default của code.
        assertDoesNotThrow(() -> withOrigins("http://localhost:*", "http://127.0.0.1:5176").validate());
    }

    @Test
    void productionOriginsAreAccepted() {
        assertDoesNotThrow(() -> withOrigins("https://qbank.example.org",
                "https://*.internal.example.org", "http://admin.local:8085").validate());
    }

    @Test
    void malformedOriginPatternsAreRejectedWithTheOffendingValue() {
        for (String bad : new String[] {"localhost:8085", "https://qbank.example.org/path",
                "http://a b", "*://x", "ftp://x.example", "http://x.example:0",
                "https://x.example:99999", "*"}) {
            IllegalStateException failure = assertThrows(IllegalStateException.class,
                    () -> withOrigins(bad).validate(), "phải chặn giá trị: " + bad);
            assertTrue(failure.getMessage().contains(bad),
                    "thông báo phải nêu đúng phần tử sai để người vận hành sửa: " + failure.getMessage());
        }
    }
}
