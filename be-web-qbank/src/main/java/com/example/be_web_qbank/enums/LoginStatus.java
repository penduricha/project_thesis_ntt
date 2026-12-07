package com.example.be_web_qbank.enums;

public enum LoginStatus {
    OK,
    MOBILE_CONFLICT,
    BAD_CREDENTIALS,
    TOTP_REQUIRED,
    TOTP_INVALID,
    LOCKED
}