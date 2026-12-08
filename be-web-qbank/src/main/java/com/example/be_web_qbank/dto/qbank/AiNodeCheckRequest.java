package com.example.be_web_qbank.dto.qbank;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Thân POST /web/admin/ai/nodes/check. */
public record AiNodeCheckRequest(
        @NotBlank @Size(max = 512) String url,
        @NotBlank @Size(max = 512) String token) {
}
