package com.example.be_web_qbank.security;

import com.example.be_web_qbank.chat.ChatProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WebSocketOriginValidatorTest {
    @Test
    void acceptsOnlyConfiguredExactOriginsAndPatterns() {
        ChatProperties properties = new ChatProperties();
        properties.getWs().setAllowedOriginPatterns(List.of(
                "https://qbank.example", "http://localhost:*"));
        WebSocketOriginValidator validator = new WebSocketOriginValidator(properties);

        assertTrue(validator.isAllowed("https://qbank.example"));
        assertTrue(validator.isAllowed("http://localhost:5173"));
        assertFalse(validator.isAllowed("https://qbank.example.evil.invalid"));
        assertFalse(validator.isAllowed("https://attacker.invalid"));
        assertFalse(validator.isAllowed(null));
        assertFalse(validator.isAllowed(" "));
    }
}
