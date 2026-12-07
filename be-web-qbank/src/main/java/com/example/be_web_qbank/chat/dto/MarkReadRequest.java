package com.example.be_web_qbank.chat.dto;

import jakarta.validation.constraints.NotNull;

public record MarkReadRequest(@NotNull Long lastReadMessageId) {
}
