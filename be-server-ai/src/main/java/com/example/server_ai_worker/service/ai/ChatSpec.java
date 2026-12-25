package com.example.server_ai_worker.service.ai;

import java.util.Map;

import com.example.server_ai_worker.config.AiProperties;

/** One Ollama request plus non-sensitive provenance persisted with the task parameters. */
public record ChatSpec(
        String systemPrompt,
        String userPrompt,
        String formatSchemaJson,
        AiProperties.Options options,
        Map<String, Object> provenance) {

    public ChatSpec(String systemPrompt, String userPrompt, String formatSchemaJson, AiProperties.Options options) {
        this(systemPrompt, userPrompt, formatSchemaJson, options, Map.of());
    }

    public ChatSpec {
        provenance = provenance == null ? Map.of() : Map.copyOf(provenance);
    }
}
