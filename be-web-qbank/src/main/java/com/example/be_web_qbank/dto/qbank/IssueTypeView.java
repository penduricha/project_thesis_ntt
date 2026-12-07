package com.example.be_web_qbank.dto.qbank;

public record IssueTypeView(
        String issueType,
        String labelVi,
        boolean evaluated,
        Integer sortOrder) {
}
