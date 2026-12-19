package com.example.be_web_qbank.service.redis;

import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.model.redis.AdminAccessToken;
import com.example.be_web_qbank.model.redis.AdminRefreshToken;
import com.example.be_web_qbank.security.AuthSessionStore;
import io.lettuce.core.RedisBusyException;

import java.util.Map;
import java.util.Optional;

public interface AdminTokenService {

    /** Current account state and role loaded together for a just-validated access token. */
    record AuthenticatedAdmin(AuthSessionStore.Identity identity, Role role) { }

    /** Validates token/session/account once and returns current role without a second repository read in filters. */
    Optional<AuthenticatedAdmin> authenticateAccessToken(String jwtToken, AuthSessionStore.Client expectedClient)
            throws RedisBusyException;

    public boolean addAdminAccessToken(AdminAccessToken adminAccessToken)  throws RedisBusyException;

    public boolean findAdminAccessTokenByJwtToken(String jwtToken) throws RedisBusyException;

    public boolean addAdminRefreshToken(AdminRefreshToken adminRefreshToken)  throws RedisBusyException;

    public boolean findAdminRefreshTokenByJwtToken(String jwtToken) throws RedisBusyException;

    public boolean removeAdminRefreshTokenByJwtToken(String jwtToken) throws RedisBusyException;

    public void removeAdminAccessTokenByJwtToken(String jwtToken) throws RedisBusyException;

    public Map<String, Object> createTokenAdmin(AuthSessionStore.Identity identity) throws RedisBusyException;
}
