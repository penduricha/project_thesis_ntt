package com.example.be_web_qbank.chat.dto;

import jakarta.validation.constraints.NotNull;

public record CreateDirectRequest(@NotNull Long peerId) {
}
