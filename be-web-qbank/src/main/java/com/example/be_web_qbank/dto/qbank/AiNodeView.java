package com.example.be_web_qbank.dto.qbank;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Trạng thái một node Colab do be-server-ai quản lý. Không bao giờ chứa token. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record AiNodeView(
        String name,
        String url,
        boolean enabled,
        boolean hasToken,
        String status,
        int inFlight,
        int maxConcurrency,
        int failCount,
        long cooldownUntilMs,
        long lastLatencyMs,
        double tokensPerSec,
        String modelDigest,
        String runtimeVersion,
        String lastError) {
}
