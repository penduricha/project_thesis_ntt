package com.example.be_web_qbank.dto.qbank;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Kết quả kiểm tra kết nối một node Colab do be-server-ai thực hiện. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AiNodeCheckResponse(
        boolean reachable,
        boolean authorized,
        Boolean modelPresent,
        Long latencyMs,
        String modelDigest,
        String runtimeVersion,
        String error) {
}
