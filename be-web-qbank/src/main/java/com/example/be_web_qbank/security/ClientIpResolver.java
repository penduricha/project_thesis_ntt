package com.example.be_web_qbank.security;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Uses X-Real-IP only when the TCP peer is an explicitly trusted proxy. NGINX overwrites
 * X-Real-IP with $remote_addr; requests from every other peer ignore forwarded headers.
 */
@Component
public final class ClientIpResolver {
    private final Set<String> trustedProxyPeers;

    public ClientIpResolver(@Value("${app.security.trusted-proxy-ips:}") String configuredPeers) {
        this.trustedProxyPeers = Arrays.stream(configuredPeers.split(","))
                .map(ClientIpResolver::canonicalIp)
                .filter(ip -> ip != null)
                .collect(Collectors.toUnmodifiableSet());
    }

    public String resolve(HttpServletRequest request) {
        String peer = request.getRemoteAddr();
        String canonicalPeer = canonicalIp(peer);
        if (canonicalPeer != null && trustedProxyPeers.contains(canonicalPeer)) {
            String forwarded = canonicalIp(request.getHeader("X-Real-IP"));
            if (forwarded != null) return forwarded;
        }
        return peer;
    }

    /** Parse numeric IPv4/IPv6 literals only; never perform DNS lookup on a request header. */
    private static String canonicalIp(String value) {
        if (value == null || value.isBlank()) return null;
        String candidate = value.trim();
        if (candidate.indexOf(':') >= 0) {
            // A colon forces InetAddress down the numeric IPv6 parser (it cannot be a hostname).
            if (!candidate.matches("[0-9a-fA-F:.]+")) return null;
            try {
                InetAddress parsed = InetAddress.getByName(candidate);
                return parsed.getHostAddress().toLowerCase();
            } catch (UnknownHostException e) {
                return null;
            }
        }

        String[] octets = candidate.split("\\.", -1);
        if (octets.length != 4) return null;
        StringBuilder canonical = new StringBuilder();
        for (String octet : octets) {
            if (!octet.matches("0|[1-9][0-9]{0,2}")) return null;
            int number;
            try {
                number = Integer.parseInt(octet);
            } catch (NumberFormatException e) {
                return null;
            }
            if (number > 255) return null;
            if (!canonical.isEmpty()) canonical.append('.');
            canonical.append(number);
        }
        return canonical.toString();
    }
}
