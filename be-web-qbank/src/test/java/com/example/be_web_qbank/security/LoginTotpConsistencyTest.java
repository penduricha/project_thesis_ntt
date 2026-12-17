package com.example.be_web_qbank.security;

import com.example.be_web_qbank.dto.AdminLoginDTO;
import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.LoginStatus;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.model.jpa.TotpCredential;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.jpa.TotpCredentialRepository;
import com.example.be_web_qbank.security.password.MgmtPassword;
import com.example.be_web_qbank.security.private_key.CryptoService;
import com.example.be_web_qbank.security.totp.TotpLoginVerifier;
import com.example.be_web_qbank.service.jpa.impl.AdminLoginServiceImpl;
import com.example.be_web_qbank.service.jpa.impl.AuthAuditService;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LoginTotpConsistencyTest {
    private final AdminRepository admins = mock(AdminRepository.class);
    private final TotpCredentialRepository credentials = mock(TotpCredentialRepository.class);
    private final MgmtPassword passwords = mock(MgmtPassword.class);
    private final AuthenticationRateLimiter limiter = mock(AuthenticationRateLimiter.class);
    private final AuthSessionStore sessions = mock(AuthSessionStore.class);
    private final AdminTokenService tokens = mock(AdminTokenService.class);
    private final TotpLoginVerifier verifier = mock(TotpLoginVerifier.class);
    private final CryptoService crypto = mock(CryptoService.class);
    // Mock repositories only; this supplies real transaction synchronizations,
    // but does not prove MariaDB locking or Redis/DB failure behavior.
    private static class TestTransactionManager extends AbstractPlatformTransactionManager {
        boolean failCommit;
        @Override protected Object doGetTransaction() { return new Object(); }
        @Override protected void doBegin(Object transaction, TransactionDefinition definition) { }
        @Override protected void doCommit(DefaultTransactionStatus status) {
            if (failCommit) throw new org.springframework.transaction.TransactionSystemException("test commit failure");
        }
        @Override protected void doRollback(DefaultTransactionStatus status) { }
    }
    private final TestTransactionManager transactionManager = new TestTransactionManager();
    private final TransactionTemplate tx = new TransactionTemplate(transactionManager);
    private final AdminLoginServiceImpl login = new AdminLoginServiceImpl(admins, credentials, passwords,
            verifier, crypto, mock(AuthAuditService.class), limiter, sessions, tokens, tx);
    private final AdminLoginDTO request = new AdminLoginDTO(7L, "password");

    private void account(Boolean enabled, Optional<TotpCredential> credential) {
        Admin admin = new Admin();
        admin.setAdminId(7L);
        admin.setPassword("hash");
        admin.setAccountStatus(AccountStatus.ACTIVE);
        admin.setTotpEnabled(enabled);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        when(admins.findForTotpUpdate(7L)).thenReturn(admin);
        when(passwords.matches("password", "hash")).thenReturn(true);
        when(credentials.findFirstByAdmin_AdminIdAndConfirmedTrueOrderByConfirmedAtDesc(7L))
                .thenReturn(credential);
    }

    @Test
    void pendingOrUnknownAccountStatusCannotAuthenticateOnWebOrMobile() {
        for (AccountStatus blocked : new AccountStatus[]{AccountStatus.PENDING, AccountStatus.LOCKED,
                AccountStatus.DISABLED, null}) {
            account(false, Optional.empty());
            Admin admin = admins.findAdminByAdminId(7L);
            admin.setAccountStatus(blocked);

            assertEquals(LoginStatus.BAD_CREDENTIALS, login.login(request, "peer", "ua").status(),
                    "Web login must deny status " + blocked);
            assertEquals(LoginStatus.BAD_CREDENTIALS,
                    login.loginMobile(request, "peer", "ua", "device", "ANDROID").status(),
                    "Mobile login must deny status " + blocked);
        }
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void missingCredentialWithEnabledOrUnknownFlagNeverOpensEitherSession() {
        for (Boolean flag : new Boolean[]{true, null}) {
            account(flag, Optional.empty());
            assertEquals(LoginStatus.BAD_CREDENTIALS, login.login(request, "peer", "ua").status());
            assertEquals(LoginStatus.BAD_CREDENTIALS, login.loginMobile(request, "peer", "ua", "device", "ANDROID").status());
        }
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void confirmedCredentialRequiresTotpEvenWhenFlagIsFalseOrUnknown() {
        for (Boolean flag : new Boolean[]{false, null}) {
            account(flag, Optional.of(new TotpCredential()));
            assertEquals(LoginStatus.TOTP_REQUIRED, login.login(request, "peer", "ua").status());
            assertEquals(LoginStatus.TOTP_REQUIRED, login.loginMobile(request, "peer", "ua", "device", "ANDROID").status());
        }
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void enablingTwoFaBetweenInitialReadAndLockedRecheckDeniesPasswordOnlyLogin() {
        account(false, Optional.empty());
        TotpCredential newCredential = new TotpCredential();
        when(credentials.findFirstByAdmin_AdminIdAndConfirmedTrueOrderByConfirmedAtDesc(7L))
                .thenReturn(Optional.empty(), Optional.of(newCredential));
        assertEquals(LoginStatus.BAD_CREDENTIALS, login.login(request, "peer", "ua").status());
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void passwordChangedBeforeLockedRecheckNeverOpensSession() {
        account(false, Optional.empty());
        Admin updated = new Admin();
        updated.setAdminId(7L);
        updated.setPassword("different-hash");
        updated.setTotpEnabled(false);
        when(admins.findForTotpUpdate(7L)).thenReturn(updated);
        assertEquals(LoginStatus.BAD_CREDENTIALS, login.login(request, "peer", "ua").status());
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void disablingTwoFaAfterTotpVerificationDoesNotIssueTokensFromOldCredential() {
        TotpCredential credential = new TotpCredential();
        credential.setCredentialId(42L);
        credential.setKdfSalt(new byte[16]);
        credential.setIv(new byte[12]);
        credential.setSecretCipher(new byte[48]);
        account(true, Optional.of(credential));
        request.setTotpCode("123456");
        when(credentials.findFirstByAdmin_AdminIdAndConfirmedTrueOrderByConfirmedAtDesc(7L))
                .thenReturn(Optional.of(credential), Optional.empty());
        when(crypto.decrypt(any(byte[].class), any(byte[].class), any(byte[].class), eq(1), eq(7L)))
                .thenReturn("test-secret");
        when(verifier.verify(eq(7L), eq("test-secret"), eq(30), eq(6), eq("HmacSHA256"),
                eq("123456"), any())).thenReturn(new TotpLoginVerifier.Outcome(TotpLoginVerifier.Result.OK, 0, 1));
        assertEquals(LoginStatus.BAD_CREDENTIALS, login.login(request, "peer", "ua").status());
        verifyNoInteractions(sessions, tokens);
    }

    @Test
    void failedCommitAttemptsToRevokeTheNewSession() {
        account(false, Optional.empty());
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        when(sessions.open(eq(7L), eq(AuthSessionStore.Client.WEB), isNull(), isNull(), eq("peer")))
                .thenReturn(Optional.of(identity));
        when(tokens.createTokenAdmin(identity)).thenReturn(Map.of("accessToken", "access", "refreshToken", "refresh"));
        transactionManager.failCommit = true;
        assertThrows(org.springframework.transaction.TransactionSystemException.class,
                () -> login.login(request, "peer", "ua"));
        verify(sessions).revoke(identity);
    }

    @Test
    void explicitlyDisabledWithoutConfirmedCredentialStillAllowsPasswordLogin() {
        account(false, Optional.empty());
        AuthSessionStore.Identity identity = new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        when(sessions.open(eq(7L), eq(AuthSessionStore.Client.WEB), isNull(), isNull(), eq("peer")))
                .thenReturn(Optional.of(identity));
        when(tokens.createTokenAdmin(identity)).thenReturn(Map.of("accessToken", "access", "refreshToken", "refresh"));
        assertEquals(LoginStatus.OK, login.login(request, "peer", "ua").status());
    }
}
