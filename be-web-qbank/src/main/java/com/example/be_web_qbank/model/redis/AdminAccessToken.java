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
// Khớp AdminJwtTokenProvider.ACCESS_TOKEN_EXPIRATION = 5 phút (300s).
@RedisHash(value = "admin_access_tokens", timeToLive = 300)
public class AdminAccessToken implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    private Long adminAccessTokenId;

    private Long adminId;

    /** SHA-256 digest of the access JWT. New writes must never store the raw bearer token. */
    @Indexed
    private String tokenHash;

    /** Legacy field retained only to lazily migrate pre-hardening Redis records. */
    @Indexed
    private String jwtToken;

    private LocalDateTime dateLogin;

    /** Source-compatible constructor for older tests/tools that create a legacy-shaped model. */
    public AdminAccessToken(Long adminAccessTokenId, Long adminId, String legacyJwtToken, LocalDateTime dateLogin) {
        this(adminAccessTokenId, adminId, null, legacyJwtToken, dateLogin);
    }
}
