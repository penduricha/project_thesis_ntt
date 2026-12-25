package com.example.be_web_qbank.chat.ws;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.chat.ChatProperties;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Bản đồ adminId -> các kết nối đang mở (web và điện thoại cùng lúc). Nằm trong bộ nhớ nên chỉ đúng khi chạy MỘT
 * instance Spring; từ hai instance trở lên phải thêm Redis Pub/Sub (mục 16 của thiết kế).
 */
@Slf4j
@Component
public class ChatSessionRegistry {

    /** Phiên bị thu hồi (đăng xuất, đăng nhập nơi khác, tài khoản bị khóa): client không nối lại. */
    public static final CloseStatus SESSION_REVOKED = new CloseStatus(4001, "session revoked");
    /** Khung client gửi sai định dạng hoặc quá lớn. */
    public static final CloseStatus BAD_FRAME = new CloseStatus(4002, "bad frame");
    /** Server gửi không kịp cho client này. */
    public static final CloseStatus SLOW_CONSUMER = new CloseStatus(4003, "slow consumer");
    /** No client frame observed before the idle timeout. */
    public static final CloseStatus IDLE_TIMEOUT = new CloseStatus(4000, "idle timeout");
    /** The ACCESS token used to open this socket has expired. */
    public static final CloseStatus ACCESS_TOKEN_EXPIRED = new CloseStatus(4004, "access token expired");

    private final Map<Long, CopyOnWriteArrayList<ChatConnection>> byAdmin = new ConcurrentHashMap<>();
    private final Map<ChatConnection, ScheduledFuture<?>> accessExpiryTasks = new ConcurrentHashMap<>();
    private final ScheduledExecutorService expiryScheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
        Thread thread = new Thread(runnable, "chat-access-expiry");
        thread.setDaemon(true);
        return thread;
    });
    private final ChatProperties properties;
    private final AuthSessionStore sessions;

    public ChatSessionRegistry(ChatProperties properties, AuthSessionStore sessions) {
        this.properties = properties;
        this.sessions = sessions;
    }

    /** Số kết nối đang mở của một admin (dùng để từ chối sớm ở bước bắt tay). */
    public int count(Long adminId) {
        List<ChatConnection> list = byAdmin.get(adminId);
        return list == null ? 0 : list.size();
    }

    /**
     * Đăng ký kết nối. Trả false nếu admin đã đủ số kết nối tối đa (kiểm tra nguyên tử, vì hai lần bắt tay có thể
     * cùng qua bước kiểm tra sớm).
     */
    public boolean register(ChatConnection connection) {
        int max = properties.getWs().getMaxConnectionsPerAdmin();
        boolean[] added = {false};
        byAdmin.compute(connection.adminId(), (id, list) -> {
            CopyOnWriteArrayList<ChatConnection> current = list != null ? list : new CopyOnWriteArrayList<>();
            if (current.size() < max) {
                current.add(connection);
                added[0] = true;
            }
            return current.isEmpty() ? null : current;
        });
        if (added[0]) scheduleAccessExpiry(connection);
        return added[0];
    }

    public void unregister(ChatConnection connection) {
        ScheduledFuture<?> expiryTask = accessExpiryTasks.remove(connection);
        if (expiryTask != null) expiryTask.cancel(false);
        byAdmin.computeIfPresent(connection.adminId(), (id, list) -> {
            list.remove(connection);
            return list.isEmpty() ? null : list;
        });
    }

    private void scheduleAccessExpiry(ChatConnection connection) {
        if (expiryScheduler.isShutdown()) return;
        Instant expiry = connection.accessExpiresAt();
        if (!expiry.isAfter(Instant.now())) {
            unregister(connection);
            connection.close(ACCESS_TOKEN_EXPIRED);
            return;
        }
        long delayMillis = Math.max(1L, Duration.between(Instant.now(), expiry).toMillis());
        ScheduledFuture<?> task = expiryScheduler.schedule(() -> {
            accessExpiryTasks.remove(connection);
            if (!expiry.isAfter(Instant.now())) {
                unregister(connection);
                connection.close(ACCESS_TOKEN_EXPIRED);
            } else {
                // If the system clock moved backwards, wait only for the remaining lifetime.
                scheduleAccessExpiry(connection);
            }
        }, delayMillis, TimeUnit.MILLISECONDS);
        accessExpiryTasks.put(connection, task);
        // The connection may have closed between registration and task installation.
        if (!connection.isOpen() || !isRegistered(connection)) {
            ScheduledFuture<?> installed = accessExpiryTasks.remove(connection);
            if (installed != null) installed.cancel(false);
        }
    }

    private boolean isRegistered(ChatConnection connection) {
        List<ChatConnection> list = byAdmin.get(connection.adminId());
        return list != null && list.contains(connection);
    }

    /** Gửi cùng một chuỗi JSON tới mọi kết nối của các admin trong danh sách (chuyển JSON một lần, dùng cho mọi phiên). */
    public void sendToAdmins(Collection<Long> adminIds, String json) {
        Set<Long> distinct = new LinkedHashSet<>(adminIds);
        for (Long adminId : distinct) {
            List<ChatConnection> connections = byAdmin.get(adminId);
            if (connections == null) {
                continue;
            }
            for (ChatConnection connection : connections) {
                sendTo(connection, json);
            }
        }
    }

    /**
     * Gửi tới một kết nối. Lỗi gửi (đầy bộ đệm, quá thời gian, đứt) chỉ làm đóng chính kết nối đó: dữ liệu đã nằm trong
     * CSDL và client tự kéo bù khi nối lại, nên không bao giờ để lỗi lan sang người khác hay request gốc.
     */
    public void sendTo(ChatConnection connection, String json) {
        if (!connection.isOpen()) {
            unregister(connection);
            return;
        }
        if (!enforceSession(connection)) return;
        try {
            connection.send(json);
        } catch (Exception e) {
            log.debug("Chat: gửi tới adminId={} lỗi, đóng kết nối: {}", connection.adminId(), e.toString());
            unregister(connection);
            connection.close(SLOW_CONSUMER);
        }
    }

    /** Revalidate token expiry and server-side session before every outbound frame and on each sweep. */
    public boolean enforceSession(ChatConnection connection) {
        if (!connection.accessExpiresAt().isAfter(java.time.Instant.now())) {
            unregister(connection);
            connection.close(ACCESS_TOKEN_EXPIRED);
            return false;
        }
        AuthSessionStore.State state = sessions.state(connection.identity());
        if (state == AuthSessionStore.State.ACTIVE) return true;
        unregister(connection);
        connection.close(state == AuthSessionStore.State.REVOKED ? SESSION_REVOKED : CloseStatus.SERVER_ERROR);
        return false;
    }

    public void closeSession(AuthSessionStore.Identity identity) {
        List<ChatConnection> connections = byAdmin.get(identity.adminId());
        if (connections == null) return;
        for (ChatConnection connection : connections) {
            if (identity.equals(connection.identity())) {
                unregister(connection);
                connection.close(SESSION_REVOKED);
            }
        }
    }

    /** Đóng mọi kết nối của một admin (chỉ dùng khi cần thu hồi toàn bộ). */
    public void closeAll(Long adminId, CloseStatus status) {
        List<ChatConnection> connections = byAdmin.remove(adminId);
        if (connections != null) {
            connections.forEach(c -> c.close(status));
        }
    }

    /** Ảnh chụp mọi kết nối (cho bộ dọn kết nối im lặng). */
    public List<ChatConnection> snapshot() {
        List<ChatConnection> all = new ArrayList<>();
        byAdmin.values().forEach(all::addAll);
        return all;
    }

    @PreDestroy
    void closeEverything() {
        expiryScheduler.shutdownNow();
        accessExpiryTasks.values().forEach(task -> task.cancel(false));
        accessExpiryTasks.clear();
        for (ChatConnection connection : snapshot()) {
            connection.close(CloseStatus.GOING_AWAY);
        }
        byAdmin.clear();
    }
}
