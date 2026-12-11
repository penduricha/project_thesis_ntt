package com.example.be_web_qbank.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ClientIpResolverTest {
    @Test
    void acceptsSingleIpHeaderOnlyFromExactTrustedProxy() {
        ClientIpResolver resolver = new ClientIpResolver("172.30.240.10");
        MockHttpServletRequest proxied = new MockHttpServletRequest();
        proxied.setRemoteAddr("172.30.240.10");
        proxied.addHeader("X-Real-IP", "198.51.100.7");
        assertEquals("198.51.100.7", resolver.resolve(proxied));

        MockHttpServletRequest direct = new MockHttpServletRequest();
        direct.setRemoteAddr("172.30.240.11");
        direct.addHeader("X-Real-IP", "203.0.113.9");
        assertEquals("172.30.240.11", resolver.resolve(direct));
    }

    @Test
    void rejectsNonIpForwardedValuesAndFallsBackToPeer() {
        ClientIpResolver resolver = new ClientIpResolver("172.30.240.10");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("172.30.240.10");
        request.addHeader("X-Real-IP", "attacker.example, 198.51.100.7");
        assertEquals("172.30.240.10", resolver.resolve(request));
    }
}
