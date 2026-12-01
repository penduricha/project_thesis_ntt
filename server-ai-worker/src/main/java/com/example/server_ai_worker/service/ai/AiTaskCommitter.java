package com.example.server_ai_worker.service.ai;

import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.server_ai_worker.model.jpa.AiSuggestion;
import com.example.server_ai_worker.repository.jpa.AiSuggestionRepository;
import com.example.server_ai_worker.repository.jpa.AiTaskRepository;

/** The row update locks the task; suggestions and success commit or roll back together. */
@Service
public class AiTaskCommitter {
    private final AiTaskRepository tasks;
    private final AiSuggestionRepository suggestions;

    public AiTaskCommitter(AiTaskRepository tasks, AiSuggestionRepository suggestions) {
        this.tasks = tasks;
        this.suggestions = suggestions;
    }

    @Transactional
    public boolean succeed(String taskId, String claim, List<AiSuggestion> rows,
                           String result, String raw, String model, String modelDigest,
                           String runtimeVersion, String promptVersion, String params,
                           String usage, Integer ms) {
        if (tasks.markSucceeded(taskId, claim, result, raw, model, modelDigest,
                runtimeVersion, promptVersion, params, usage, ms) != 1) return false;
        if (!rows.isEmpty()) suggestions.saveAllAndFlush(rows);
        return true;
    }
}
