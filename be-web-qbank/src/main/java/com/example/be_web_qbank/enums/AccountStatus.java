package com.example.be_web_qbank.enums;

public enum AccountStatus {
    PENDING,   // tài khoản mới, chưa được kích hoạt tường minh
    ACTIVE,    // đang hoạt động
    LOCKED,    // bị khoá tạm do nhập sai nhiều lần
    DISABLED   // bị vô hiệu hoá
}
