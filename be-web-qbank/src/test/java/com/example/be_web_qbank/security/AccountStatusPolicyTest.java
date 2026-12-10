package com.example.be_web_qbank.security;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.model.jpa.Admin;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Chính sách login là ALLOW-LIST: chỉ ACTIVE được duyệt (xem Admin#isLoginAllowed).
 * AccountStatusPolicyTest trước đây lại khẳng định PENDING/null vẫn login được —
 * đó là hành vi fail-open, đã đổi cùng chiều với migration kích hoạt tài khoản cũ.
 */
class AccountStatusPolicyTest {
    @Test
    void onlyActiveAccountsMayLogIn() {
        Admin admin = new Admin();
        admin.setAccountStatus(AccountStatus.ACTIVE);
        assertTrue(admin.isLoginAllowed(), "ACTIVE phải được login");

        for (AccountStatus blocked : new AccountStatus[]{
                AccountStatus.PENDING, AccountStatus.LOCKED, AccountStatus.DISABLED, null}) {
            admin.setAccountStatus(blocked);
            assertFalse(admin.isLoginAllowed(), "Phải chặn trạng thái " + blocked);
        }
    }

    @Test
    void newAdminIsUsableBecauseSelfRegistrationDoesNotExistYet() {
        // DataInitializer/DBA là nguồn tạo admin duy nhất; mặc định ACTIVE giữ cho
        // tài khoản vừa tạo không bị khoá im lặng. Nếu thêm luồng self-registration,
        // đổi mặc định về PENDING và sửa test này có chủ đích.
        assertTrue(new Admin().isLoginAllowed());
    }
}
