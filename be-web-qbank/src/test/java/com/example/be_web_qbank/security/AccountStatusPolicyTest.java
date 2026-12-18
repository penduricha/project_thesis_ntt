package com.example.be_web_qbank.security;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.model.jpa.Admin;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AccountStatusPolicyTest {
    @Test
    void onlyActivatedAccountsCanLogIn() {
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        assertTrue(admin.isLoginAllowed());

        for (AccountStatus status : new AccountStatus[]{AccountStatus.PENDING, AccountStatus.LOCKED, AccountStatus.DISABLED, null}) {
            admin.setAccountStatus(status);
            assertFalse(admin.isLoginAllowed(), "status must fail closed: " + status);
        }
    }
}
