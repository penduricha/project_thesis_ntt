package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.dto.qbank.ImportQuestionsRequest;
import com.example.be_web_qbank.dto.qbank.QuestionDetail;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ImportTimeBudgetTest {
    @Test void stopsBeforeStartingAnotherTransactionAndReportsCommittedRows() {
        AtomicLong clock = new AtomicLong();
        QuestionService questions = mock(QuestionService.class);
        QuestionDetail first = mock(QuestionDetail.class);
        when(questions.create(any(), eq(7L))).thenAnswer(invocation -> {
            clock.set(QuestionImportService.START_BUDGET_NANOS);
            return first;
        });
        var service = new QuestionImportService(questions, clock::get);
        var row1 = new ImportQuestionsRequest.Row("one", "stem", "a", "b", "c", "d", "A", null);
        var row2 = new ImportQuestionsRequest.Row("two", "stem", "a", "b", "c", "d", "A", null);
        var result = service.importQuestions(new ImportQuestionsRequest(1L, 2L, 1, List.of(row1, row2)), 7L);
        assertEquals(1, result.saved());
        assertEquals(2, result.failedAt());
        assertEquals("IMPORT_TIME_BUDGET", result.errorCode());
        assertEquals(List.of(first), result.questions());
        assertFalse(result.uncertain());
        verify(questions, times(1)).create(any(), eq(7L));
    }
}
