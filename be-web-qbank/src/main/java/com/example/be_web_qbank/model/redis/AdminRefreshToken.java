package com.example.be_web_qbank.model.redis;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import org.springframework.data.annotation.Id;
import org.springframework.data.redis.core.RedisHash;
import org.springframework.data.redis.core.index.Indexed;

import java.io.Serial;
import java.io.Serializable;
import java.time.LocalDateTime;

@Setter
@Getter
@ToString(exclude = {"tokenHash", "jwtToken"})
@NoArgsConstructor
@AllArgsConstructor
// Khớp AdminJwtTokenProvider.REFRESH_TOKEN_EXPIRATION = 7 ngày (604800s), tránh giữ key rác 23 ngày.
@RedisHash(value = "admin_refresh_tokens", timeToLive = 604800)
public class AdminRefreshToken implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    private Long adminRefreshTokenId;

    private Long adminId;

    /** SHA-256 digest of the refresh JWT. New writes must never store the raw bearer token. */
    @Indexed
    private String tokenHash;

    /** Legacy field retained only to lazily migrate pre-hardening Redis records. */
    @Indexed
    private String jwtToken;

    private LocalDateTime dateLogin;

    /** Source-compatible constructor for older tests/tools that create a legacy-shaped model. */
    public AdminRefreshToken(Long adminRefreshTokenId, Long adminId, String legacyJwtToken, LocalDateTime dateLogin) {
        this(adminRefreshTokenId, adminId, null, legacyJwtToken, dateLogin);
    }
}
