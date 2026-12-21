package com.example.be_web_qbank.service.redis.impl;

import com.example.be_web_qbank.security.AuthSessionStore;
import com.example.be_web_qbank.model.redis.AdminAccessToken;
import com.example.be_web_qbank.model.redis.AdminRefreshToken;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.repository.redis.AdminAccessTokenRepository;
import com.example.be_web_qbank.repository.redis.AdminRefreshTokenRepository;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import com.example.be_web_qbank.service.redis.AdminTokenService.AuthenticatedAdmin;
import io.lettuce.core.RedisBusyException;
import org.springframework.stereotype.Service;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.time.Duration;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

@Service
public class AdminTokenServiceImpl implements AdminTokenService {

    private static final Duration REFRESH_REPLAY_TTL = Duration.ofMinutes(10);
    private static final long REFRESH_PENDING_WINDOW_MS = Duration.ofMinutes(2).toMillis();
    private static final String REFRESH_REQUEST_MARKER_PREFIX = "request:";
    private static final String ENCRYPTED_REPLAY_PREFIX = "v1.";

    public record RefreshReplay(Long adminId, String accessToken, String refreshToken) { }

    private final AdminAccessTokenRepository adminAccessTokenRepository;

    private final AdminRefreshTokenRepository adminRefreshTokenRepository;

    private final AdminRepository adminRepository;

    private final AdminJwtTokenProvider adminJwtTokenProvider;
    private final StringRedisTemplate redis;
    private final AuthSessionStore sessions;

    public AdminTokenServiceImpl(AdminAccessTokenRepository adminAccessTokenRepository, AdminRefreshTokenRepository adminRefreshTokenRepository, AdminRepository adminRepository, AdminJwtTokenProvider adminJwtTokenProvider, StringRedisTemplate redis, AuthSessionStore sessions) {
        this.adminAccessTokenRepository = adminAccessTokenRepository;
        this.adminRefreshTokenRepository = adminRefreshTokenRepository;
        this.adminRepository = adminRepository;
        this.adminJwtTokenProvider = adminJwtTokenProvider;
        this.redis = redis;
        this.sessions = sessions;
    }

    @Override
    public boolean addAdminAccessToken(AdminAccessToken adminAccessToken) throws RedisBusyException {
        if (adminAccessToken == null || adminAccessToken.getJwtToken() == null
                || adminAccessToken.getJwtToken().isBlank()) return false;
        String rawJwt = adminAccessToken.getJwtToken();
        if (findAccessTokenRecord(rawJwt, false) != null) return false;

        adminAccessToken.setTokenHash(sha256Hex(rawJwt));
        adminAccessToken.setJwtToken(null);
        adminAccessTokenRepository.save(adminAccessToken);
        return true;
    }

    @Override
    public Optional<AuthenticatedAdmin> authenticateAccessToken(
            String jwtToken, AuthSessionStore.Client expectedClient) throws RedisBusyException {
        if (expectedClient == null) return Optional.empty();
        return validateAccessToken(jwtToken, expectedClient);
    }

    @Override
    public boolean findAdminAccessTokenByJwtToken(String jwtToken) throws RedisBusyException {
        return validateAccessToken(jwtToken, null).isPresent();
    }

    /** One account read supplies both the login-allowed check and the current role. */
    private Optional<AuthenticatedAdmin> validateAccessToken(
            String jwtToken, AuthSessionStore.Client expectedClient) {
        if (jwtToken == null || jwtToken.isBlank()) return Optional.empty();
        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "ACCESS");
        if (identity == null || (expectedClient != null && identity.client() != expectedClient)) {
            return Optional.empty();
        }

        if (!sessions.isActive(identity)) return Optional.empty();
        AdminAccessToken storedToken = findAccessTokenRecord(jwtToken, false);
        if (storedToken == null || !identity.adminId().equals(storedToken.getAdminId())) {
            return Optional.empty();
        }

        // Intentionally read current DB state on each request: account locks and role changes take effect
        // immediately, while this one result serves both authorization checks in the servlet filters.
        Admin admin = adminRepository.findAdminByAdminId(identity.adminId());
        if (admin == null || !admin.isLoginAllowed()) return Optional.empty();

        // Strip the raw bearer JWT only after signature, session, stored identity and account state are validated.
        if (storedToken.getJwtToken() != null) findAccessTokenRecord(jwtToken, true);
        return Optional.of(new AuthenticatedAdmin(identity, admin.getRole()));
    }

    /**
     * New records are indexed by SHA-256 digest only. The caller may read a legacy record without modifying it;
     * it must request migration only after JWT, session, stored identity and account state have been validated.
     */
    private AdminAccessToken findAccessTokenRecord(String rawJwt, boolean migrateLegacy) {
        if (rawJwt == null || rawJwt.isBlank()) return null;
        String tokenHash = sha256Hex(rawJwt);
        AdminAccessToken current = adminAccessTokenRepository.findAdminAccessTokenByTokenHash(tokenHash);
        if (current != null) {
            if (migrateLegacy && current.getJwtToken() != null) {
                current.setJwtToken(null);
                return adminAccessTokenRepository.save(current);
            }
            return current;
        }

        AdminAccessToken legacy = adminAccessTokenRepository.findAdminAccessTokenByJwtToken(rawJwt);
        if (legacy == null) {
            // Recheck after legacy lookup to handle another request migrating the same record concurrently.
            current = adminAccessTokenRepository.findAdminAccessTokenByTokenHash(tokenHash);
            if (current != null && migrateLegacy && current.getJwtToken() != null) {
                current.setJwtToken(null);
                return adminAccessTokenRepository.save(current);
            }
            return current;
        }
        if (!migrateLegacy) return legacy;
        legacy.setTokenHash(tokenHash);
        legacy.setJwtToken(null);
        return adminAccessTokenRepository.save(legacy);
    }

    @Override
    public boolean addAdminRefreshToken(AdminRefreshToken adminRefreshToken) throws RedisBusyException {
        if (adminRefreshToken == null || adminRefreshToken.getJwtToken() == null
                || adminRefreshToken.getJwtToken().isBlank()) return false;
        String rawJwt = adminRefreshToken.getJwtToken();
        if (findRefreshTokenRecord(rawJwt, false) != null) return false;

        adminRefreshToken.setTokenHash(sha256Hex(rawJwt));
        adminRefreshToken.setJwtToken(null);
        adminRefreshTokenRepository.save(adminRefreshToken);
        return true;
    }

    /** New refresh records use a token digest; raw legacy values are migrated on successful token use. */
    private AdminRefreshToken findRefreshTokenRecord(String rawJwt, boolean migrateLegacy) {
        if (rawJwt == null || rawJwt.isBlank()) return null;
        String tokenHash = sha256Hex(rawJwt);
        AdminRefreshToken current = adminRefreshTokenRepository.findAdminRefreshTokenByTokenHash(tokenHash);
        if (current != null) {
            if (migrateLegacy && current.getJwtToken() != null) {
                current.setJwtToken(null);
                return adminRefreshTokenRepository.save(current);
            }
            return current;
        }

        AdminRefreshToken legacy = adminRefreshTokenRepository.findAdminRefreshTokenByJwtToken(rawJwt);
        if (legacy == null) {
            current = adminRefreshTokenRepository.findAdminRefreshTokenByTokenHash(tokenHash);
            if (current != null && migrateLegacy && current.getJwtToken() != null) {
                current.setJwtToken(null);
                return adminRefreshTokenRepository.save(current);
            }
            return current;
        }
        if (!migrateLegacy) return legacy;
        legacy.setTokenHash(tokenHash);
        legacy.setJwtToken(null);
        return adminRefreshTokenRepository.save(legacy);
    }

    @Override
    public boolean findAdminRefreshTokenByJwtToken(String jwtToken) throws RedisBusyException {
        if (jwtToken == null || jwtToken.isBlank()) return false;
        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "REFRESH");
        if (identity == null || Boolean.TRUE.equals(redis.hasKey(consumedKey(jwtToken)))
                || !sessions.isActive(identity) || !isAccountAllowed(identity.adminId())) return false;
        AdminRefreshToken storedToken = findRefreshTokenRecord(jwtToken, false);
        if (storedToken == null || !identity.adminId().equals(storedToken.getAdminId())) return false;
        if (storedToken.getJwtToken() != null) storedToken = findRefreshTokenRecord(jwtToken, true);
        return storedToken != null && identity.adminId().equals(storedToken.getAdminId());
    }

//    String accessToken = jwtTokenProvider.generateAccessToken(adminFound.getAdminId());
//    String refreshToken = jwtTokenProvider.generateRefreshToken(adminFound.getAdminId());
    @Override
    public boolean removeAdminRefreshTokenByJwtToken(String jwtToken) throws RedisBusyException {
        return consumeRefreshToken(jwtToken, "1");
    }

    /** Claims a one-use refresh token for a stable client request ID. */
    public boolean removeAdminRefreshTokenByJwtToken(String jwtToken, String requestId) throws RedisBusyException {
        if (!isValidRefreshIdempotencyKey(requestId)) return false;
        String marker = refreshRequestMarker(requestId, System.currentTimeMillis());
        return consumeRefreshToken(jwtToken, marker);
    }

    private boolean consumeRefreshToken(String jwtToken, String marker) throws RedisBusyException {
        Long adminId = adminJwtTokenProvider.parseRefreshTokenAdminId(jwtToken);
        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "REFRESH");
        if (adminId == null || identity == null || !adminId.equals(identity.adminId())
                || !sessions.isActive(identity) || !isAccountAllowed(identity.adminId())) return false;
        AdminRefreshToken token = findRefreshTokenRecord(jwtToken, false);
        if (token == null || !adminId.equals(token.getAdminId())) return false;
        if (token.getJwtToken() != null) token = findRefreshTokenRecord(jwtToken, true);
        if (token == null || !adminId.equals(token.getAdminId())) return false;
        // A distributed one-use claim, kept longer than the maximum refresh-token lifetime.
        // If deletion fails, the claim remains and subsequent refresh attempts fail closed.
        Boolean claimed = redis.opsForValue().setIfAbsent(consumedKey(jwtToken), marker, Duration.ofDays(31));
        if (!Boolean.TRUE.equals(claimed)) return false;
        adminRefreshTokenRepository.delete(token);
        return true;
    }

    public static boolean isValidRefreshIdempotencyKey(String requestId) {
        return requestId != null && requestId.matches("[0-9a-f]{64}");
    }

    /** Returns the prior rotation result only for the same token, request ID and active client session. */
    public RefreshReplay findRefreshReplay(String jwtToken, String requestId, AuthSessionStore.Client expectedClient) {
        if (!isValidRefreshIdempotencyKey(requestId)) return null;
        AuthSessionStore.Identity identity = refreshIdentity(jwtToken, expectedClient);
        if (identity == null) return null;
        String marker = redis.opsForValue().get(consumedKey(jwtToken));
        if (!matchesRefreshRequest(marker, requestId)) return null;

        String replayKey = refreshReplayKey(jwtToken, requestId);
        String stored = redis.opsForValue().get(replayKey);
        if (stored == null) return null;
        boolean legacyPlaintext = !stored.startsWith(ENCRYPTED_REPLAY_PREFIX);
        String payload;
        try {
            // Plaintext values are accepted only for the one-time migration window created by an older deploy.
            payload = legacyPlaintext ? stored : adminJwtTokenProvider.decryptRefreshReplay(stored);
        } catch (IllegalArgumentException e) {
            return null;
        }
        int separator = payload.indexOf('\n');
        if (separator <= 0 || separator == payload.length() - 1 || payload.indexOf('\n', separator + 1) >= 0) return null;
        String accessToken = payload.substring(0, separator);
        String refreshToken = payload.substring(separator + 1);
        // The access token may have expired while the app was offline; the active
        // refresh token in this cached pair is what makes the replay recoverable.
        AuthSessionStore.Identity replayIdentity = refreshIdentity(refreshToken, expectedClient);
        if (!identity.equals(replayIdentity) || !findAdminRefreshTokenByJwtToken(refreshToken)) return null;
        if (legacyPlaintext) {
            // Migrate an old raw replay response in place, rather than keeping bearer tokens in Redis.
            redis.opsForValue().set(replayKey, adminJwtTokenProvider.encryptRefreshReplay(payload), REFRESH_REPLAY_TTL);
        }
        return new RefreshReplay(identity.adminId(), accessToken, refreshToken);
    }

    /** A same-ID retry while the first rotation is still being committed must not be misreported as revoked. */
    public boolean isRefreshRotationPending(String jwtToken, String requestId, AuthSessionStore.Client expectedClient) {
        if (!isValidRefreshIdempotencyKey(requestId) || refreshIdentity(jwtToken, expectedClient) == null) return false;
        if (redis.opsForValue().get(refreshReplayKey(jwtToken, requestId)) != null) return false;
        String marker = redis.opsForValue().get(consumedKey(jwtToken));
        String prefix = refreshRequestMarkerPrefix(requestId);
        if (marker == null || !marker.startsWith(prefix)) return false;
        try {
            long claimedAt = Long.parseLong(marker.substring(prefix.length()));
            long age = System.currentTimeMillis() - claimedAt;
            return age >= 0 && age <= REFRESH_PENDING_WINDOW_MS;
        } catch (NumberFormatException ignored) {
            return false;
        }
    }

    /** Persists the exact response before the controller sends it to the client. */
    public void storeRefreshReplay(String jwtToken, String requestId, AuthSessionStore.Identity identity,
                                   String accessToken, String refreshToken) {
        if (!isValidRefreshIdempotencyKey(requestId) || identity == null ||
                accessToken == null || accessToken.isBlank() || accessToken.indexOf('\n') >= 0 ||
                refreshToken == null || refreshToken.isBlank() || refreshToken.indexOf('\n') >= 0) {
            throw new IllegalArgumentException("Invalid refresh replay data");
        }
        AuthSessionStore.Identity tokenIdentity = refreshIdentity(jwtToken, identity.client());
        AuthSessionStore.Identity replayIdentity = refreshIdentity(refreshToken, identity.client());
        if (!identity.equals(tokenIdentity) || !identity.equals(replayIdentity) ||
                !findAdminRefreshTokenByJwtToken(refreshToken) || !matchesRefreshRequest(
                redis.opsForValue().get(consumedKey(jwtToken)), requestId)) {
            throw new IllegalStateException("Refresh rotation claim changed");
        }
        redis.opsForValue().set(refreshReplayKey(jwtToken, requestId),
                adminJwtTokenProvider.encryptRefreshReplay(accessToken + '\n' + refreshToken), REFRESH_REPLAY_TTL);
    }

    private AuthSessionStore.Identity refreshIdentity(String jwtToken, AuthSessionStore.Client expectedClient) {
        AuthSessionStore.Identity identity = adminJwtTokenProvider.parseIdentity(jwtToken, "REFRESH");
        return identity != null && identity.client() == expectedClient && sessions.isActive(identity) &&
                isAccountAllowed(identity.adminId()) ? identity : null;
    }

    private static boolean matchesRefreshRequest(String marker, String requestId) {
        return marker != null && isValidRefreshIdempotencyKey(requestId) &&
                marker.startsWith(refreshRequestMarkerPrefix(requestId));
    }

    private static String refreshRequestMarker(String requestId, long claimedAt) {
        return refreshRequestMarkerPrefix(requestId) + claimedAt;
    }

    private static String refreshRequestMarkerPrefix(String requestId) {
        return REFRESH_REQUEST_MARKER_PREFIX + sha256Hex(requestId) + ":";
    }

    private static String refreshReplayKey(String jwtToken, String requestId) {
        return "auth:refresh:replay:" + sha256Hex(jwtToken) + ":" + sha256Hex(requestId);
    }

    @Override
    public void removeAdminAccessTokenByJwtToken(String jwtToken) throws RedisBusyException {
        if (jwtToken == null || jwtToken.isBlank()) return;
        String tokenHash = sha256Hex(jwtToken);
        AdminAccessToken hashed = adminAccessTokenRepository.findAdminAccessTokenByTokenHash(tokenHash);
        AdminAccessToken legacy = adminAccessTokenRepository.findAdminAccessTokenByJwtToken(jwtToken);
        if (hashed != null) adminAccessTokenRepository.delete(hashed);
        if (legacy != null && legacy != hashed && (hashed == null || !java.util.Objects.equals(
                legacy.getAdminAccessTokenId(), hashed.getAdminAccessTokenId()))) {
            adminAccessTokenRepository.delete(legacy);
        }
    }

    @Override
    public Map<String, Object> createTokenAdmin(AuthSessionStore.Identity identity) throws RedisBusyException {
        Map<String, Object> dataResult = new HashMap<>();
        if (identity == null || !sessions.isActive(identity)) return dataResult;
        Long adminId = identity.adminId();

        Admin adminFound = adminRepository.findAdminByAdminId(adminId);

        if(adminFound != null && adminFound.isLoginAllowed()) {
            String accessToken = adminJwtTokenProvider.generateAccessToken(adminId, identity);
            String refreshToken = adminJwtTokenProvider.generateRefreshToken(adminId, identity);
            LocalDateTime now = LocalDateTime.now();

            AdminAccessToken adminAccessToken = new AdminAccessToken();
            adminAccessToken.setJwtToken(accessToken);
            adminAccessToken.setAdminId(adminId);
            adminAccessToken.setDateLogin(now);

            if (addAdminAccessToken(adminAccessToken)) {
                AdminRefreshToken adminRefreshToken = new AdminRefreshToken();
                adminRefreshToken.setJwtToken(refreshToken);
                adminRefreshToken.setAdminId(adminId);
                adminRefreshToken.setDateLogin(now);

                // Lưu Refresh Token thành công -> Trả về kết quả cho FE
                try {
                    if (addAdminRefreshToken(adminRefreshToken)) {
                        dataResult.put("adminId", adminFound.getAdminId());
                        dataResult.put("accessToken", accessToken);
                        dataResult.put("refreshToken", refreshToken);
                    } else {
                        removeAdminAccessTokenByJwtToken(accessToken);
                    }
                } catch (RuntimeException e) {
                    try { removeAdminAccessTokenByJwtToken(accessToken); } catch (RuntimeException ignored) { }
                    throw e;
                }
            }
        }
        return dataResult;
    }
    private boolean isAccountAllowed(Long adminId) {
        if (adminId == null) return false;
        Admin admin = adminRepository.findAdminByAdminId(adminId);
        return admin != null && admin.isLoginAllowed();
    }

    private static String consumedKey(String token) {
        return "auth:refresh:consumed:" + sha256Hex(token);
    }

    private static String sha256Hex(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

}
