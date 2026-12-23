package com.example.server_ai_worker.dto.ai;

import java.time.Instant;
import java.util.List;

import com.example.server_ai_worker.model.jpa.AiSuggestion;
import com.example.server_ai_worker.model.jpa.AiTask;
import com.example.server_ai_worker.util.IssueTypeTaxonomy;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

public record TaskView(
        String taskId,
        String taskType,
        String status,
        Integer attemptCount,
        String errorCode,
        String errorMessage,
        Instant createdAt,
        Instant startedAt,
        Instant finishedAt,
        Integer inferenceMs,
        String modelName,
        String modelDigest,
        String runtimeVersion,
        String promptVersion,
        String node,
        JsonNode input,
        JsonNode result,
        JsonNode params,
        JsonNode usage,
        List<SuggestionView> suggestions) {

    public static TaskView of(AiTask t, ObjectMapper om, List<AiSuggestion> suggestions) {
        JsonNode usage = parse(om, t.getUsageJson());
        JsonNode result = canonicalizeResult(parse(om, t.getResultJson()));
        String node = usage != null && usage.hasNonNull("node") ? usage.get("node").asText() : null;
        return new TaskView(
                t.getTaskId(),
                t.getTaskType() == null ? null : t.getTaskType().getValue(),
                t.getStatus() == null ? null : t.getStatus().getValue(),
                t.getAttemptCount(),
                t.getErrorCode(),
                t.getErrorMessage(),
                t.getCreatedAt(),
                t.getStartedAt(),
                t.getFinishedAt(),
                t.getInferenceMs(),
                t.getModelName(),
                t.getModelDigest(),
                t.getRuntimeVersion(),
                t.getPromptVersion(),
                node,
                parse(om, t.getInputJson()),
                result,
                parse(om, t.getParamsJson()),
                usage,
                suggestions == null ? List.of() : suggestions.stream().map(SuggestionView::of).toList());
    }

    private static JsonNode canonicalizeResult(JsonNode result) {
        if (result == null || !result.isObject()) {
            return result;
        }
        JsonNode suggestions = result.get("suggestions");
        if (suggestions != null && suggestions.isArray()) {
            for (JsonNode suggestion : suggestions) {
                if (suggestion instanceof ObjectNode object && object.path("issue_type").isTextual()) {
                    object.put("issue_type", IssueTypeTaxonomy.canonicalCode(
                            object.path("issue_type").asText()));
                }
            }
        }
        return result;
    }

    private static JsonNode parse(ObjectMapper om, String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return om.readTree(json);
        } catch (Exception e) {
            return null;
        }
    }
}
