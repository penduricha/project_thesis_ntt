package com.example.server_ai_worker.service.ai;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Offline entry point for scoring the exact three-rule E1 baseline over a private JSON question array. */
public final class E1BaselineBatchRunner {
    private static final List<String> SCORED_ISSUES = List.of("spelling", "grammar", "logic", "distractor");

    private E1BaselineBatchRunner() {
    }

    public static void main(String[] args) throws IOException {
        if (args.length != 2) {
            throw new IllegalArgumentException("Expected input JSON path and output predictions CSV path");
        }
        Path inputPath = Path.of(args[0]);
        Path outputPath = Path.of(args[1]);
        JsonNode questions = new ObjectMapper().readTree(inputPath.toFile());
        if (questions == null || !questions.isArray() || questions.size() == 0) {
            throw new IllegalArgumentException("Input must be a non-empty JSON array of manifest questions");
        }

        RulePreflightChecker checker = new RulePreflightChecker();
        Files.createDirectories(outputPath.toAbsolutePath().getParent());
        try (BufferedWriter output = Files.newBufferedWriter(outputPath, StandardCharsets.UTF_8,
                StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE)) {
            output.write("item_id,issue_type,predicted\n");
            for (JsonNode question : questions) {
                String itemId = text(question, "item_id");
                if (itemId.isBlank()) {
                    throw new IllegalArgumentException("Every input question must have a non-empty item_id");
                }
                Set<String> predicted = new LinkedHashSet<>();
                for (RulePreflightChecker.Finding finding : checker.checkE1(question)) {
                    if (SCORED_ISSUES.contains(finding.issueType())) {
                        predicted.add(finding.issueType());
                    }
                }
                for (String issue : SCORED_ISSUES) {
                    output.write(csv(itemId));
                    output.write(',');
                    output.write(issue);
                    output.write(',');
                    output.write(predicted.contains(issue) ? "1\n" : "0\n");
                }
            }
        }
        System.out.printf("E1 baseline scored %d questions; wrote %s%n", questions.size(), outputPath);
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? "" : value.asText("");
    }

    private static String csv(String value) {
        if (value.indexOf(',') < 0 && value.indexOf('"') < 0 && value.indexOf('\n') < 0 && value.indexOf('\r') < 0) {
            return value;
        }
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }
}
