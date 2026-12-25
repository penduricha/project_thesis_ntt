package com.example.be_web_qbank.dto;

import jakarta.validation.constraints.Size;

/** Bounded request shape for the mobile password/TOTP login endpoint. */
public record MobileAdminLoginRequest(
        Long adminId,
        @Size(max = 128) String password,
        @Size(max = 16) String totpCode,
        @Size(max = 100) String deviceName,
        @Size(max = 20) String platform) {
}
