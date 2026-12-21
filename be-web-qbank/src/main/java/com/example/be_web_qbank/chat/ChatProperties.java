package com.example.be_web_qbank.chat;

import jakarta.annotation.PostConstruct;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Ánh xạ khối "chat:" trong application.yaml. Mọi con số của module chat nằm ở đây, không viết cứng trong mã.
 * Giá trị mặc định bên dưới khớp với bảng cấu hình ở tài liệu thiết kế (mục 13 và 14).
 */
@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "chat")
public class ChatProperties implements EnvironmentAware {

    private static final Set<String> LOCAL_WILDCARD_PROFILES =
            Set.of("dev", "development", "local", "test");
    private static final Set<String> PRODUCTION_PROFILES = Set.of("prod", "production");
    private static final Set<String> LOCAL_WILDCARD_ORIGINS =
            Set.of("http://localhost:*", "http://127.0.0.1:*");

    @Getter(AccessLevel.NONE)
    @Setter(AccessLevel.NONE)
    private transient Environment environment;

    @Override
    public void setEnvironment(Environment environment) {
        this.environment = environment;
    }

    @PostConstruct
    public void validate() {
        if (ws == null) {
            throw new IllegalStateException("chat.ws phải được cấu hình.");
        }
        String[] activeProfiles = environment == null ? new String[0] : environment.getActiveProfiles();
        boolean allowLocalWildcards = activeProfiles.length > 0
                && Arrays.stream(activeProfiles).allMatch(LOCAL_WILDCARD_PROFILES::contains);
        boolean productionProfile = Arrays.stream(activeProfiles).anyMatch(ChatProperties::isProductionProfile);
        validateAllowedOriginPatterns(ws.allowedOriginPatterns, allowLocalWildcards, productionProfile);
    }

    /** Package-visible for focused configuration tests. */
    static void validateAllowedOriginPatterns(List<String> patterns, boolean allowLocalWildcards) {
        validateAllowedOriginPatterns(patterns, allowLocalWildcards, false);
    }

    static void validateAllowedOriginPatterns(List<String> patterns, boolean allowLocalWildcards,
                                              boolean requireHttpsOrigins) {
        if (patterns == null || patterns.isEmpty()) {
            throw new IllegalStateException(
                    "chat.ws.allowed-origin-patterns phải được cấu hình rõ ràng (ít nhất một origin). " +
                    "Không được để trống hoặc mặc định localhost.");
        }
        for (String configured : patterns) {
            if (configured == null || configured.isBlank()) {
                throw new IllegalStateException("chat.ws.allowed-origin-patterns không được chứa giá trị trống.");
            }
            String origin = configured.trim();
            if (origin.contains("*")) {
                if (allowLocalWildcards && LOCAL_WILDCARD_ORIGINS.contains(origin)) continue;
                throw new IllegalStateException(
                        "WebSocket Origin wildcard bị từ chối. Chỉ cho phép http://localhost:* hoặc " +
                        "http://127.0.0.1:* khi bật profile dev/local/test; production phải dùng origin HTTPS chính xác.");
            }
            try {
                URI uri = URI.create(origin);
                String scheme = uri.getScheme();
                if (scheme == null || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))
                        || (requireHttpsOrigins && !scheme.equalsIgnoreCase("https"))
                        || uri.getHost() == null || uri.getRawUserInfo() != null
                        || (uri.getRawPath() != null && !uri.getRawPath().isEmpty())
                        || uri.getRawQuery() != null || uri.getRawFragment() != null
                        || uri.getPort() < -1 || uri.getPort() > 65_535) {
                    throw new IllegalArgumentException("not an origin");
                }
            } catch (IllegalArgumentException e) {
                String requirement = requireHttpsOrigins
                        ? "Origin WebSocket production phải là HTTPS chính xác"
                        : "Origin WebSocket phải là origin HTTP(S) chính xác";
                throw new IllegalStateException(requirement + ", không có path/query/fragment: " + origin);
            }
        }
    }

    private static boolean isProductionProfile(String profile) {
        if (profile == null) return false;
        String normalized = profile.trim().toLowerCase(Locale.ROOT);
        return PRODUCTION_PROFILES.contains(normalized)
                || normalized.startsWith("prod-") || normalized.startsWith("production-");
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
         * Origin cho chat, 2FA và liveness WebSocket. Local port wildcards chỉ được bật với profile dev/local/test;
         * profile production phải dùng origin HTTPS chính xác. Client chat mobile gốc có thể không gửi Origin; 2FA
         * và liveness vẫn yêu cầu Origin được cho phép.
         */
        private List<String> allowedOriginPatterns =
                new ArrayList<>(List.of("http://localhost:*", "http://127.0.0.1:*"));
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
