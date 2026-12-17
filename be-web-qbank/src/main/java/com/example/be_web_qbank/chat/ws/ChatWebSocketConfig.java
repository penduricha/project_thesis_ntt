package com.example.be_web_qbank.chat.ws;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.service.redis.impl.SystemAvailabilityHandshakeInterceptor;
import com.example.be_web_qbank.service.redis.impl.SystemAvailabilityWebSocketHandler;
import com.example.be_web_qbank.service.redis.impl.TwoFaWebSocketHandler;
import com.example.be_web_qbank.service.redis.impl.TwoFaWebSocketHandshakeInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

/**
 * Đăng ký các WebSocket chat, sự kiện 2FA và kiểm tra liveness của Spring (các URL đầy đủ có context-path /api).
 * Mỗi socket dùng đúng danh sách Origin cho phép; chat/2FA xác thực bằng vé một lần, còn liveness chỉ trả ready/pong.
 */
@Configuration
@EnableWebSocket
public class ChatWebSocketConfig implements WebSocketConfigurer {

    public static final String PATH = "/mobile/chat/ws";

    private final ChatWebSocketHandler handler;
    private final ChatHandshakeInterceptor interceptor;
    private final TwoFaWebSocketHandler twoFaHandler;
    private final TwoFaWebSocketHandshakeInterceptor twoFaInterceptor;
    private final SystemAvailabilityWebSocketHandler availabilityHandler;
    private final SystemAvailabilityHandshakeInterceptor availabilityInterceptor;
    private final ChatProperties properties;

    public ChatWebSocketConfig(ChatWebSocketHandler handler, ChatHandshakeInterceptor interceptor,
                               TwoFaWebSocketHandler twoFaHandler,
                               TwoFaWebSocketHandshakeInterceptor twoFaInterceptor,
                               SystemAvailabilityWebSocketHandler availabilityHandler,
                               SystemAvailabilityHandshakeInterceptor availabilityInterceptor,
                               ChatProperties properties) {
        this.handler = handler;
        this.interceptor = interceptor;
        this.twoFaHandler = twoFaHandler;
        this.twoFaInterceptor = twoFaInterceptor;
        this.availabilityHandler = availabilityHandler;
        this.availabilityInterceptor = availabilityInterceptor;
        this.properties = properties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] allowedOrigins = properties.getWs().getAllowedOriginPatterns().toArray(new String[0]);
        registry.addHandler(handler, PATH)
                .addInterceptors(interceptor)
                .setAllowedOriginPatterns(allowedOrigins);
        registry.addHandler(twoFaHandler, TwoFaWebSocketHandler.PATH)
                .addInterceptors(twoFaInterceptor)
                .setAllowedOriginPatterns(allowedOrigins);
        registry.addHandler(availabilityHandler, SystemAvailabilityWebSocketHandler.PATH)
                .addInterceptors(availabilityInterceptor)
                .setAllowedOriginPatterns(allowedOrigins);
    }

    /** Giới hạn bộ đệm khung của container: khung client chỉ là ping vài chục byte, không cần 8 KB mặc định trở lên. */
    @Bean
    public ServletServerContainerFactoryBean chatWebSocketContainer() {
        ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
        container.setMaxTextMessageBufferSize(properties.getWs().getContainerTextBufferBytes());
        container.setMaxBinaryMessageBufferSize(1_024);
        return container;
    }
}
