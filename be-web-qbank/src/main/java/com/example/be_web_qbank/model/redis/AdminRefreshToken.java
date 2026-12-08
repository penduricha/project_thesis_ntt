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
@ToString(exclude = "jwtToken")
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

    @Indexed
    private String jwtToken;

    private LocalDateTime dateLogin;
}
