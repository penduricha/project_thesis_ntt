package com.example.server_ai_worker.demo;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.service.ai.*;

/** Unit tests with mocked repositories, not a database or model evaluation. */
class AdversarialDemoTest {
    @Test void appendsOnlyMissingIdsAndNeverDeletesExistingData() {
        var repository = mock(DemoQuestionRepository.class);
        var existing = new DemoQuestion(); existing.setExtId("ADV0001");
        when(repository.findAllByExtIdStartingWithOrderByExtIdAsc("ADV")).thenReturn(List.of(existing));
        var seeder = new DemoQuestionSeeder(repository, new ObjectMapper());
        assertEquals(1999, seeder.addAdversarial());
        var captor = ArgumentCaptor.forClass(DemoQuestion.class);
        verify(repository, times(1999)).save(captor.capture());
        assertTrue(captor.getAllValues().stream().noneMatch(q -> q.getExtId().equals("ADV0001")));
        assertTrue(captor.getAllValues().stream().allMatch(q -> q.getExplanation() == null && q.getExtId().startsWith("ADV")));
        verify(repository, never()).deleteAllInBatch();
    }

    @Test void endpointRefusesActiveRunAndDoesNotDeleteHistory() {
        var questions = mock(DemoQuestionRepository.class);
        var runs = mock(DemoEvalRunRepository.class);
        var items = mock(DemoEvalItemRepository.class);
        var seeder = mock(DemoQuestionSeeder.class);
        var controller = new DemoEvalController(questions, runs, items, seeder, mock(DemoEvalService.class), new AiProperties());
        when(runs.countRunning()).thenReturn(1L, 0L);
        assertEquals(HttpStatus.CONFLICT, controller.seedAdversarial().getStatusCode());
        verify(seeder, never()).addAdversarial();
        when(seeder.addAdversarial()).thenReturn(2000);
        when(questions.countByExtIdStartingWith("ADV")).thenReturn(2000L);
        assertEquals(2000, controller.seedAdversarial().getBody().get("loaded"));
        verify(items, never()).deleteAllInBatch(); verify(runs, never()).deleteAllInBatch();
    }

    @Test void runSelectionUsesOnlyAdvAndRejectsInvalidOrEmptyDataset() {
        var q = mock(DemoQuestionRepository.class);
        var runs = mock(DemoEvalRunRepository.class);
        var run = mock(DemoEvalRun.class);
        when(run.getId()).thenReturn(7L);
        when(runs.saveAndFlush(any(DemoEvalRun.class))).thenReturn(run);
        when(runs.findById(7L)).thenReturn(Optional.of(run));
        when(q.countByExtIdStartingWith("ADV")).thenReturn(2000L);
        var service = new DemoEvalService(q, runs, mock(DemoEvalItemRepository.class), mock(AiPromptFactory.class),
                mock(OllamaClient.class), mock(AiResultParser.class), mock(NodePool.class),
                mock(RulePreflightChecker.class), new AiProperties(), new ObjectMapper());
        try {
            assertThrows(IllegalArgumentException.class, () -> service.start("rule", null, "invalid"));
            service.start("rule", 100, "adversarial");
            verify(q, timeout(TimeUnit.SECONDS.toMillis(5))).findAllByExtIdStartingWithOrderByExtIdAsc("ADV");
            verify(q, never()).findAllByOrderByExtIdAsc();
            when(q.countByExtIdStartingWith("ADV")).thenReturn(0L);
            assertThrows(IllegalStateException.class, () -> service.start("rule", null, "adversarial"));
        } finally { service.shutdown(); }
    }
}
