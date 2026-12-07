package com.example.be_web_qbank.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.cors.CorsConfiguration;

import static org.junit.jupiter.api.Assertions.*;

class CorsConfigurationTest {
    private CorsConfiguration cors(String origins) {
        SecurityConfig config = new SecurityConfig();
        ReflectionTestUtils.setField(config, "allowedOriginsRaw", origins);
        return config.corsConfigurationSource().getCorsConfiguration(new MockHttpServletRequest("GET", "/web/admin/questions"));
    }

    @Test void onlyExplicitOriginsAreAllowedWithCredentials() {
        CorsConfiguration config = cors("https://qbank.example, https://*.example, *");
        assertNotNull(config);
        assertEquals("https://qbank.example", config.checkOrigin("https://qbank.example"));
        assertNull(config.checkOrigin("https://other.example"));
        assertNull(config.checkOrigin("http://localhost:5173"));
        assertEquals(Boolean.TRUE, config.getAllowCredentials());
    }

    @Test void emptyOrInvalidConfigurationDoesNotEnableLocalhost() {
        for (String origins : new String[] { "", "*", "https://*.example" }) {
            CorsConfiguration config = cors(origins);
            assertNotNull(config);
            assertNull(config.checkOrigin("http://localhost:5173"));
            assertNull(config.checkOrigin("https://foo.example"));
        }
    }
}
