package com.example.be_web_qbank.service.qbank;

import java.util.Locale;

/** Canonical labels used by the UI and evaluation; legacy database codes remain untouched. */
final class IssueTypeTaxonomy {

    static final String GRAMMAR = "grammar";
    static final String PRESENTATION = "presentation";
    static final String STYLE = "style";
    static final String GRAMMAR_LABEL_VI = "Ngữ pháp và diễn đạt";

    private IssueTypeTaxonomy() {
    }

    /** Maps the retired presentation class to the current grammar/expression class on reads. */
    static String canonicalCode(String issueType) {
        if (issueType == null) {
            return null;
        }
        String normalized = issueType.trim().toLowerCase(Locale.ROOT);
        return PRESENTATION.equals(normalized) ? GRAMMAR : normalized;
    }

    static String displayLabel(String issueType, String storedLabel) {
        String canonical = canonicalCode(issueType);
        if (GRAMMAR.equals(canonical)) {
            return GRAMMAR_LABEL_VI;
        }
        if (storedLabel != null && !storedLabel.isBlank()) {
            return storedLabel.trim();
        }
        return canonical == null ? "" : canonical;
    }

    /** A legacy style row must never become a scored class, even if an older DB marks it so. */
    static boolean isEvaluated(String issueType, Boolean storedValue) {
        return Boolean.TRUE.equals(storedValue) && !STYLE.equals(canonicalCode(issueType));
    }
}
