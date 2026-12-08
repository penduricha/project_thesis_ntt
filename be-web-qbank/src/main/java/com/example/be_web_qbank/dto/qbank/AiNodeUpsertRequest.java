package com.example.be_web_qbank.dto.qbank;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/** Thân PUT /web/admin/ai/nodes/{name}. Bỏ trống token khi muốn giữ nguyên token đã lưu trên worker. */
public record AiNodeUpsertRequest(
        @Size(max = 512) String url,
        @Size(max = 512) String token,
        Boolean enabled,
        @Min(1) @Max(8) Integer maxConcurrency) {
}
