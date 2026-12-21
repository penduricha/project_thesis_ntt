package com.example.be_web_qbank.repository.redis;

import com.example.be_web_qbank.model.redis.AdminAccessToken;


import org.springframework.data.repository.CrudRepository;
import org.springframework.stereotype.Repository;

@Repository
//'org.springframework.boot:spring-boot-starter-data-redis'
public interface AdminAccessTokenRepository extends CrudRepository<AdminAccessToken, Long> {

    AdminAccessToken findAdminAccessTokenByTokenHash(String tokenHash);

    /** Legacy lookup used only to migrate a valid pre-hardening token into tokenHash. */
    AdminAccessToken findAdminAccessTokenByJwtToken(String legacyJwtToken);

}
