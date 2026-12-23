package com.example.server_ai_worker.util;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.example.server_ai_worker.model.jpa.IssueType;

/** Canonical issue taxonomy for API reads; legacy rows remain unchanged in MariaDB. */
public final class IssueTypeTaxonomy {

    public static final String GRAMMAR = "grammar";
    public static final String PRESENTATION = "presentation";
    public static final String STYLE = "style";
    public static final String GRAMMAR_LABEL_VI = "Ngữ pháp và diễn đạt";

    private IssueTypeTaxonomy() {
    }

    public static String canonicalCode(String issueType) {
        if (issueType == null) {
            return null;
        }
        String normalized = issueType.trim().toLowerCase(Locale.ROOT);
        return PRESENTATION.equals(normalized) ? GRAMMAR : normalized;
    }

    public static String displayLabel(String issueType, String storedLabel) {
        String canonical = canonicalCode(issueType);
        if (GRAMMAR.equals(canonical)) {
            return GRAMMAR_LABEL_VI;
        }
        if (storedLabel != null && !storedLabel.isBlank()) {
            return storedLabel.trim();
        }
        return canonical == null ? "" : canonical;
    }

    /** Keeps style visible as legacy metadata but never advertises it as a scored class. */
    public static boolean isEvaluated(String issueType, Boolean storedValue) {
        return Boolean.TRUE.equals(storedValue) && !STYLE.equals(canonicalCode(issueType));
    }

    /** Collapses legacy aliases and prefers the canonical database row when both rows exist. */
    public static List<IssueType> canonicalCatalog(List<IssueType> storedTypes) {
        if (storedTypes == null || storedTypes.isEmpty()) {
            return List.of();
        }
        Map<String, CatalogEntry> byCode = new LinkedHashMap<>();
        for (IssueType stored : storedTypes) {
            if (stored == null) {
                continue;
            }
            String storedCode = stored.getIssueType();
            String code = canonicalCode(storedCode);
            if (code == null || code.isBlank()) {
                continue;
            }
            boolean canonicalSource = code.equals(storedCode.trim().toLowerCase(Locale.ROOT));
            CatalogEntry current = byCode.get(code);
            if (current != null && (!canonicalSource || current.canonicalSource())) {
                continue;
            }
            IssueType canonical = new IssueType(
                    code,
                    displayLabel(code, stored.getLabelVi()),
                    isEvaluated(code, stored.getEvaluated()),
                    stored.getSortOrder() == null ? 0 : stored.getSortOrder());
            byCode.put(code, new CatalogEntry(canonical, canonicalSource));
        }
        return byCode.values().stream()
                .map(CatalogEntry::issueType)
                .sorted(java.util.Comparator.comparing(IssueType::getSortOrder)
                        .thenComparing(IssueType::getIssueType))
                .toList();
    }

    private record CatalogEntry(IssueType issueType, boolean canonicalSource) {
    }
}
