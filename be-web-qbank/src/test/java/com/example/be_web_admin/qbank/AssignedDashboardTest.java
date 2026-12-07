package com.example.be_web_admin.qbank;

import com.example.be_web_admin.enums.ai.SuggestionDecisionD;
import com.example.be_web_admin.enums.qbank.QuestionStatusD;
import com.example.be_web_admin.repository.jpa.ai.AiSuggestionRepository;
import com.example.be_web_admin.repository.jpa.ai.AiTaskRepository;
import com.example.be_web_admin.repository.jpa.qbank.QuestionRepository;
import com.example.be_web_admin.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_admin.service.qbank.DashboardService;
import com.example.be_web_admin.service.qbank.UiStateStore;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Scoped counts must use subject-specific repository calls, never the global Redis cache. */
class AssignedDashboardTest {
    @Test void sumsAssignedSubjectsWithoutUsingGlobalAggregatesOrCache() {
        var questions = mock(QuestionRepository.class);
        var subjects = mock(SubjectRepository.class);
        var suggestions = mock(AiSuggestionRepository.class);
        var tasks = mock(AiTaskRepository.class);
        var state = mock(UiStateStore.class);
        var dashboard = new DashboardService(questions, subjects, suggestions, tasks, state);
        when(questions.countBySubjectIdAndStatus(10L, QuestionStatusD.ACTIVE)).thenReturn(2L);
        when(questions.countBySubjectIdAndStatus(12L, QuestionStatusD.ACTIVE)).thenReturn(3L);
        when(questions.countBySubjectIdAndStatusAndUpdatedAtGreaterThanEqual(eq(10L), eq(QuestionStatusD.ACTIVE), any())).thenReturn(1L);
        when(questions.countBySubjectIdAndStatusAndUpdatedAtGreaterThanEqual(eq(12L), eq(QuestionStatusD.ACTIVE), any())).thenReturn(2L);
        when(suggestions.countByDecisionForSubject(10L, SuggestionDecisionD.PENDING)).thenReturn(4L);
        when(tasks.countRunningForSubject(eq(12L), anyCollection())).thenReturn(2L);
        when(subjects.existsBySubjectIdAndIsActiveTrue(10L)).thenReturn(true);
        when(subjects.existsBySubjectIdAndIsActiveTrue(12L)).thenReturn(true);
        var result = dashboard.assignedSummary(List.of(10L, 12L));
        assertEquals(5, result.totalActive());
        assertEquals(3, result.updatedLast7Days());
        assertEquals(4, result.pendingSuggestions());
        assertEquals(2, result.runningTasks());
        assertEquals(2, result.subjectCount());
        assertFalse(result.cached());
        verify(questions, never()).countByStatus(any());
        verify(tasks, never()).countByStatusIn(anyCollection());
        verify(state, never()).readDashboard(any());
        verify(state, never()).writeDashboard(any(), any());
    }

    @Test void noAssignmentsReturnsZerosWithoutQueryingGlobalData() {
        var questions = mock(QuestionRepository.class);
        var subjects = mock(SubjectRepository.class);
        var suggestions = mock(AiSuggestionRepository.class);
        var tasks = mock(AiTaskRepository.class);
        var state = mock(UiStateStore.class);
        var result = new DashboardService(questions, subjects, suggestions, tasks, state).assignedSummary(List.of());
        assertEquals(0, result.totalActive());
        assertEquals(0, result.subjectCount());
        assertEquals(0, result.runningTasks());
        verifyNoInteractions(questions, subjects, suggestions, tasks, state);
    }
}
