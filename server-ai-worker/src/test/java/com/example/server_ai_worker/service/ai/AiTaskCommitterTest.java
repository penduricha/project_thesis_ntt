package com.example.server_ai_worker.service.ai;

import java.util.List;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.example.server_ai_worker.model.jpa.AiSuggestion;
import com.example.server_ai_worker.repository.jpa.AiSuggestionRepository;
import com.example.server_ai_worker.repository.jpa.AiTaskRepository;

class AiTaskCommitterTest {
    @Test
    void oldClaimCannotWriteSuggestions() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiSuggestionRepository suggestions = mock(AiSuggestionRepository.class);
        AiTaskCommitter committer = new AiTaskCommitter(tasks, suggestions);
        var row = mock(AiSuggestion.class);
        when(tasks.markSucceeded(eq("id"), eq("old"), anyString(), isNull(), isNull(), isNull(),
                isNull(), anyString(), anyString(), isNull(), anyInt())).thenReturn(0);
        assertFalse(committer.succeed("id", "old", List.of(row), "{}", null, null, null,
                null, "v1", "{}", null, 10));
        verify(suggestions, never()).saveAllAndFlush(any());
    }

    @Test
    void ownerWritesSuggestionsOnlyAfterGuardedSuccess() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiSuggestionRepository suggestions = mock(AiSuggestionRepository.class);
        AiTaskCommitter committer = new AiTaskCommitter(tasks, suggestions);
        var rows = List.of(mock(AiSuggestion.class));
        when(tasks.markSucceeded(eq("id"), eq("owner"), anyString(), isNull(), isNull(), isNull(),
                isNull(), anyString(), anyString(), isNull(), anyInt())).thenReturn(1);
        assertTrue(committer.succeed("id", "owner", rows, "{}", null, null, null,
                null, "v1", "{}", null, 10));
        var order = inOrder(tasks, suggestions);
        order.verify(tasks).markSucceeded("id", "owner", "{}", null, null, null, null, "v1", "{}", null, 10);
        order.verify(suggestions).saveAllAndFlush(rows);
    }
}
