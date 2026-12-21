package com.example.be_web_qbank.repository.redis;


import com.example.be_web_qbank.model.redis.AdminRefreshToken;
import org.springframework.data.repository.CrudRepository;

public interface AdminRefreshTokenRepository extends CrudRepository<AdminRefreshToken, Long> {
    AdminRefreshToken findAdminRefreshTokenByTokenHash(String tokenHash);

    /** Legacy lookup used only to migrate a valid pre-hardening token into tokenHash. */
    AdminRefreshToken findAdminRefreshTokenByJwtToken(String legacyJwtToken);
}
