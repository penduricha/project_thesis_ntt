package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.List;

import org.junit.jupiter.api.Test;

import com.example.server_ai_worker.enums.SuggestionSeverity;
import com.example.server_ai_worker.enums.SuggestionTargetField;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class RulePreflightCheckerTest {

    private final ObjectMapper om = new ObjectMapper();
    private final RulePreflightChecker checker = new RulePreflightChecker();

    @Test
    void cleanQuestionHasNoPreflightFindings() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Giao thức HTTP sử dụng cổng mặc định nào?");
        q.put("option_a", "21");
        q.put("option_b", "22");
        q.put("option_c", "80");
        q.put("option_d", "443");
        q.put("correct_label", "C");

        assertTrue(checker.check(q).isEmpty());
    }

    @Test
    void detectsDuplicateOptionsAndAnswerLeakInStem() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Thủ đô của Việt Nam là gì? (Đáp án: A)");
        q.put("option_a", "A. Hà Nội");
        q.put("option_b", "Đà Nẵng");
        q.put("option_c", "hà   nội");
        q.put("option_d", "Cần Thơ");
        q.put("correct_label", "A");

        List<RulePreflightChecker.Finding> findings = checker.check(q);
        assertEquals(2, findings.size());
        assertTrue(findings.stream().anyMatch(f ->
                "logic".equals(f.issueType()) && f.targetField() == SuggestionTargetField.STEM));
        assertTrue(findings.stream().anyMatch(f ->
                "distractor".equals(f.issueType()) && f.targetField() == SuggestionTargetField.OPTION_C));
    }
    @Test
    void detectsVietnameseUppercaseAndEnglishAnswerLeakWithoutMatchingLongerLabels() {
        ObjectNode q = om.createObjectNode();
        q.put("option_a", "one"); q.put("option_b", "two");
        q.put("option_c", "three"); q.put("option_d", "four");
        for (String stem : List.of("ĐÁP ÁN: B", "Đáp án: A", "answer = C", "KEY: D")) {
            q.put("stem", stem);
            assertTrue(checker.check(q).stream().anyMatch(f ->
                    "logic".equals(f.issueType()) && f.targetField() == SuggestionTargetField.STEM), stem);
        }
        q.put("stem", "Đáp án: AB");
        assertFalse(checker.check(q).stream().anyMatch(f ->
                "logic".equals(f.issueType()) && f.targetField() == SuggestionTargetField.STEM));
    }

    @Test
    void findsUnknownVietnameseMarkedSyllablesButDoesNotFlagUnmarkedTechnicalTerms() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "HTTP mô tả ngườii và họcc.");
        q.put("option_a", "HTTP"); q.put("option_b", "SQL");
        q.put("option_c", "API"); q.put("option_d", "QWEN");

        List<RulePreflightChecker.Finding> findings = checker.check(q);
        List<String> misspellings = findings.stream()
                .filter(f -> "spelling".equals(f.issueType()))
                .map(RulePreflightChecker.Finding::originalText)
                .toList();
        assertEquals(List.of("ngườii", "họcc"), misspellings);
        assertTrue(findings.stream().noneMatch(f -> "HTTP".equals(f.originalText())
                || "SQL".equals(f.originalText()) || "API".equals(f.originalText())));
    }

    @Test
    void acceptsBothTonePlacementsForCommonVietnameseVowelClusters() {
        VietnameseSpellingDictionary dictionary = VietnameseSpellingDictionary.loadBundled();
        for (String variant : List.of(
                "hòa", "hoà", "khóa", "khoá", "xóa", "xoá", "hóa", "hoá",
                "khỏe", "khoẻ", "thúy", "thuý", "thủy", "thuỷ")) {
            assertTrue(dictionary.contains(variant), "dictionary variant: " + variant);
        }

        ObjectNode q = om.createObjectNode();
        q.put("stem", "Khóa học, xóa dữ liệu, hòa bình và khỏe mạnh.");
        q.put("option_a", "hóa học"); q.put("option_b", "thuỷ tinh");
        q.put("option_c", "toà nhà"); q.put("option_d", "khoẻ mạnh");
        assertFalse(checker.checkE1(q).stream().anyMatch(f -> "spelling".equals(f.issueType())),
                "valid modern/legacy tone placement should not produce spelling warnings");
    }

    @Test
    void flagsOnlyAnExtremeOptionLengthOutlier() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Choose the correct option.");
        q.put("option_a", "cat"); q.put("option_b", "dog");
        q.put("option_c", "fox");
        q.put("option_d", "the answer with a clearly and substantially longer description than the others");

        List<RulePreflightChecker.Finding> findings = checker.check(q);
        List<RulePreflightChecker.Finding> outliers = findings.stream()
                .filter(f -> "distractor".equals(f.issueType())
                        && f.explanation().contains("gấp đôi trung vị"))
                .toList();
        assertEquals(1, outliers.size());
        assertEquals(SuggestionTargetField.OPTION_D, outliers.get(0).targetField());
        assertEquals(SuggestionSeverity.LOW, outliers.get(0).severity());
    }

    @Test
    void doesNotFlagOrdinaryOptionLengthDifferences() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Choose the correct option.");
        q.put("option_a", "red"); q.put("option_b", "blue");
        q.put("option_c", "green"); q.put("option_d", "yellow");

        assertFalse(checker.check(q).stream().anyMatch(f ->
                "distractor".equals(f.issueType()) && f.explanation().contains("gấp đôi trung vị")));
    }

    @Test
    void requiresBothTheRatioAndAbsoluteLengthDifferenceForAnOutlier() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Choose the correct option.");
        q.put("option_a", "a".repeat(100)); q.put("option_b", "b".repeat(100));
        q.put("option_c", "c".repeat(100)); q.put("option_d", "d".repeat(120));

        assertFalse(checker.checkE1(q).stream().anyMatch(f ->
                "distractor".equals(f.issueType()) && f.explanation().contains("gấp đôi trung vị")));
    }

    @Test
    void proposalE1SubsetDoesNotIncludeExtraProductionGuardrails() {
        ObjectNode q = om.createObjectNode();
        q.put("stem", "Answer: A");
        q.put("option_a", "one"); q.put("option_b", "two");
        q.put("option_c", "three"); q.put("option_d", "four");

        assertTrue(checker.checkE1(q).isEmpty());
        assertTrue(checker.check(q).stream().anyMatch(f ->
                "logic".equals(f.issueType()) && f.targetField() == SuggestionTargetField.STEM));
    }

}
