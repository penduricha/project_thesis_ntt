package com.example.be_web_admin.dto.qbank;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Create a subject and its root topics together. firstTopic supports older clients. */
public record SubjectCreateRequest(
        @NotBlank @Size(max = 30) String subjectCode,
        @NotBlank @Size(max = 200) String subjectName,
        @Size(max = 500) String description,
        @NotNull Boolean active,
        @Size(max = 150) String firstTopic,
        @Size(max = 100) List<String> topics) {
    public SubjectCreateRequest(String subjectCode, String subjectName, String description, Boolean active, String firstTopic) {
        this(subjectCode, subjectName, description, active, firstTopic, null);
    }
}
