package com.example.be_web_qbank.dto.qbank;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The original name provides a compare-and-set guard for concurrent renames. */
public record TopicUpdateRequest(
        @NotBlank @Size(max = 150) String topicName,
        @NotNull @Size(max = 150) String expectedName) {
}
