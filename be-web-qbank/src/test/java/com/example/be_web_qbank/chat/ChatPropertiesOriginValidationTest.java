package com.example.be_web_qbank.chat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ChatPropertiesOriginValidationTest {

    @Test
    void acceptsExactHttpAndHttpsOrigins() {
        assertDoesNotThrow(() -> ChatProperties.validateAllowedOriginPatterns(
                List.of("https://qbank.example.org", "http://localhost:5173"), false));
    }

    @Test
    void rejectsGlobalAndBroadWildcardPatternsInEveryProfile() {
        for (String pattern : List.of("*", "https://*", "https://*.example.org", "http://localhost:*")) {
            assertThrows(IllegalStateException.class,
                    () -> ChatProperties.validateAllowedOriginPatterns(List.of(pattern), false), pattern);
        }
    }

    @Test
    void onlyAllowsTheTwoLocalDevelopmentWildcardsInDevelopmentProfiles() {
        assertDoesNotThrow(() -> ChatProperties.validateAllowedOriginPatterns(
                List.of("http://localhost:*", "http://127.0.0.1:*"), true));
        assertThrows(IllegalStateException.class,
                () -> ChatProperties.validateAllowedOriginPatterns(List.of("https://*.example.org"), true));
    }

    @Test
    void startupProfileControlsWhetherLocalPortWildcardsAreAccepted() {
        ChatProperties development = new ChatProperties();
        MockEnvironment developmentEnvironment = new MockEnvironment();
        developmentEnvironment.setActiveProfiles("dev");
        development.setEnvironment(developmentEnvironment);
        development.getWs().setAllowedOriginPatterns(List.of("http://localhost:*"));
        assertDoesNotThrow(development::validate);

        ChatProperties production = new ChatProperties();
        MockEnvironment productionEnvironment = new MockEnvironment();
        productionEnvironment.setActiveProfiles("production");
        production.setEnvironment(productionEnvironment);
        production.getWs().setAllowedOriginPatterns(List.of("http://localhost:*"));
        assertThrows(IllegalStateException.class, production::validate);

        production.getWs().setAllowedOriginPatterns(List.of("http://qbank.example.org"));
        assertThrows(IllegalStateException.class, production::validate,
                "production requires an HTTPS origin even when it is exact");
        production.getWs().setAllowedOriginPatterns(List.of("https://qbank.example.org"));
        assertDoesNotThrow(production::validate);

        ChatProperties mixedProfiles = new ChatProperties();
        MockEnvironment mixedEnvironment = new MockEnvironment();
        mixedEnvironment.setActiveProfiles("dev", "production");
        mixedProfiles.setEnvironment(mixedEnvironment);
        mixedProfiles.getWs().setAllowedOriginPatterns(List.of("http://localhost:*"));
        assertThrows(IllegalStateException.class, mixedProfiles::validate,
                "a dev profile must not weaken validation when production is also active");
    }

    @Test
    void rejectsOriginsWithPathsOrMalformedValues() {
        for (String pattern : List.of("https://qbank.example.org/admin", "https://qbank.example.org?x=1", "not-an-origin")) {
            assertThrows(IllegalStateException.class,
                    () -> ChatProperties.validateAllowedOriginPatterns(List.of(pattern), false), pattern);
        }
    }
}
