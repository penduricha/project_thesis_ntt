package com.example.server_ai_worker.service.ai;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.example.server_ai_worker.enums.SuggestionSeverity;
import com.example.server_ai_worker.enums.SuggestionTargetField;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * Deterministic, model-independent preflight checks. The E1 subset is exposed separately so the
 * proposal baseline can be evaluated without counting extra production guardrails (empty fields,
 * answer leakage) as part of the three-rule E1 method.
 */
@Component
public class RulePreflightChecker {

    private static final Pattern OPTION_PREFIX = Pattern.compile("^[A-Da-d][.)\\]:]\\s*");
    private static final Pattern LEAK_PATTERN = Pattern.compile(
            "(?iu)(?:đáp\\s*án|answer|key)\\s*[:=]\\s*[A-D]\\b");
    private static final Pattern WORD_TOKEN = Pattern.compile("[\\p{L}\\p{M}]+");
    private static final int MIN_LENGTH_OUTLIER_DELTA = 20;

    private final VietnameseSpellingDictionary spellingDictionary = VietnameseSpellingDictionary.loadBundled();

    public record Finding(
            String issueType,
            SuggestionSeverity severity,
            SuggestionTargetField targetField,
            String originalText,
            String proposedText,
            String explanation) {
    }

    /** Production preflight: E1 checks plus high-confidence completeness and answer-leak guards. */
    public List<Finding> check(JsonNode input) {
        List<Finding> findings = checkE1(input);
        String stem = text(input, "stem");
        if (stem == null || stem.isBlank()) {
            findings.add(new Finding(
                    "logic", SuggestionSeverity.HIGH, SuggestionTargetField.STEM, null, null,
                    "Câu dẫn (stem) đang bị trống, cần bổ sung nội dung câu hỏi."));
        } else {
            Matcher matcher = LEAK_PATTERN.matcher(stem);
            if (matcher.find()) {
                findings.add(new Finding(
                        "logic", SuggestionSeverity.HIGH, SuggestionTargetField.STEM,
                        matcher.group(), "", "Câu dẫn đang bị lộ đáp án trực tiếp (" + matcher.group() + ")."));
            }
        }

        Map<SuggestionTargetField, String> options = options(input);
        for (var entry : options.entrySet()) {
            if (entry.getValue() == null || entry.getValue().isBlank()) {
                findings.add(new Finding(
                        "logic", SuggestionSeverity.HIGH, entry.getKey(), null, null,
                        "Phương án " + optionLabel(entry.getKey()) + " đang bị trống."));
            }
        }
        return findings;
    }

    /** Proposal E1 baseline only: spelling dictionary lookup, duplicate choices, and length outliers. */
    public List<Finding> checkE1(JsonNode input) {
        List<Finding> findings = new ArrayList<>();
        String stem = text(input, "stem");
        if (stem != null && !stem.isBlank()) {
            addSpellingFindings(SuggestionTargetField.STEM, stem, findings);
        }

        Map<SuggestionTargetField, String> options = options(input);
        Map<String, SuggestionTargetField> seen = new LinkedHashMap<>();
        for (var entry : options.entrySet()) {
            SuggestionTargetField field = entry.getKey();
            String value = entry.getValue();
            if (value == null || value.isBlank()) {
                continue;
            }
            addSpellingFindings(field, value, findings);
            String normalized = normalizeOption(value);
            SuggestionTargetField first = seen.putIfAbsent(normalized, field);
            if (first != null) {
                findings.add(new Finding(
                        "distractor", SuggestionSeverity.HIGH, field, value, null,
                        "Phương án " + optionLabel(field) + " trùng nội dung với phương án "
                                + optionLabel(first) + "."));
            }
        }

        addOptionLengthFindings(options, findings);
        return findings;
    }

    private void addSpellingFindings(SuggestionTargetField field, String raw, List<Finding> findings) {
        String nfc = Normalizer.normalize(raw, Normalizer.Form.NFC);
        Matcher matcher = WORD_TOKEN.matcher(nfc);
        Set<String> seenTokens = new LinkedHashSet<>();
        while (matcher.find()) {
            String token = matcher.group();
            if (!VietnameseSpellingDictionary.looksLikeVietnameseToken(token)
                    || spellingDictionary.contains(token)
                    || !seenTokens.add(token.toLowerCase(Locale.ROOT))) {
                continue;
            }
            findings.add(new Finding(
                    "spelling", SuggestionSeverity.LOW, field, token, null,
                    "Từ “" + token + "” không có trong từ điển tiếng Việt đi kèm. Đây chỉ là cảnh báo tra từ; "
                            + "hãy kiểm tra thủ công, nhất là với tên riêng hoặc thuật ngữ chuyên ngành."));
        }
    }

    /** Flags only unusually long choices; the threshold is a documented heuristic, not a quality verdict. */
    private static void addOptionLengthFindings(Map<SuggestionTargetField, String> options, List<Finding> findings) {
        if (options.values().stream().anyMatch(value -> value == null || value.isBlank())) {
            return;
        }

        List<OptionLength> lengths = options.entrySet().stream()
                .map(entry -> new OptionLength(entry.getKey(), entry.getValue(), optionContentLength(entry.getValue())))
                .sorted((left, right) -> Integer.compare(left.length(), right.length()))
                .toList();
        int medianTwice = lengths.get(1).length() + lengths.get(2).length();
        int longest = lengths.get(3).length();
        if (longest < medianTwice
                || 2L * longest - medianTwice < 2L * MIN_LENGTH_OUTLIER_DELTA) {
            return;
        }

        double median = medianTwice / 2.0;
        for (OptionLength option : lengths) {
            if (option.length() != longest) {
                continue;
            }
            findings.add(new Finding(
                    "distractor", SuggestionSeverity.LOW, option.field(), option.originalText(), null,
                    "Phương án " + optionLabel(option.field()) + " dài " + option.length()
                            + " ký tự, ít nhất gấp đôi trung vị " + String.format(Locale.ROOT, "%.1f", median)
                            + " và chênh tối thiểu " + MIN_LENGTH_OUTLIER_DELTA
                            + " ký tự; độ dài có thể vô tình gợi ý đáp án."));
        }
    }

    private static Map<SuggestionTargetField, String> options(JsonNode input) {
        Map<SuggestionTargetField, String> options = new LinkedHashMap<>();
        options.put(SuggestionTargetField.OPTION_A, text(input, "option_a"));
        options.put(SuggestionTargetField.OPTION_B, text(input, "option_b"));
        options.put(SuggestionTargetField.OPTION_C, text(input, "option_c"));
        options.put(SuggestionTargetField.OPTION_D, text(input, "option_d"));
        return options;
    }

    private static int optionContentLength(String raw) {
        String content = OPTION_PREFIX.matcher(Normalizer.normalize(raw.trim(), Normalizer.Form.NFC))
                .replaceFirst("")
                .replaceAll("\\s+", " ")
                .trim();
        return content.codePointCount(0, content.length());
    }

    private static String normalizeOption(String raw) {
        String nfc = Normalizer.normalize(raw.trim(), Normalizer.Form.NFC);
        String withoutPrefix = OPTION_PREFIX.matcher(nfc).replaceFirst("");
        return withoutPrefix.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT);
    }

    private static String optionLabel(SuggestionTargetField field) {
        return switch (field) {
            case OPTION_A -> "A";
            case OPTION_B -> "B";
            case OPTION_C -> "C";
            case OPTION_D -> "D";
            default -> field.getValue();
        };
    }

    private static String text(JsonNode input, String key) {
        if (input == null) {
            return null;
        }
        JsonNode node = input.get(key);
        return node == null || node.isNull() ? null : node.asText();
    }

    private record OptionLength(SuggestionTargetField field, String originalText, int length) {
    }
}
