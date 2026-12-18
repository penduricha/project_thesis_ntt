package com.example.be_web_qbank.security;

import com.example.be_web_qbank.chat.ChatProperties;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsConfiguration;

import java.util.List;

/** Checks browser Origin against the same allowlist used by WebSocketHandlerRegistration. */
@Component
public final class WebSocketOriginValidator {

    private final CorsConfiguration configuration = new CorsConfiguration();

    public WebSocketOriginValidator(ChatProperties properties) {
        List<String> patterns = properties.getWs().getAllowedOriginPatterns();
        configuration.setAllowedOriginPatterns(patterns == null ? List.of() : List.copyOf(patterns));
    }

    /** Reject missing, malformed, and unlisted Origin values before consuming a one-use socket ticket. */
    public boolean isAllowed(String origin) {
        return origin != null && !origin.isBlank() && configuration.checkOrigin(origin) != null;
    }
}
