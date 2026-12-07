package com.example.be_web_admin.qbank;

import com.example.be_web_admin.controller.web.*;
import com.example.be_web_admin.dto.qbank.*;
import com.example.be_web_admin.exception.qbank.QBankException;
import com.example.be_web_admin.service.qbank.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Controller delegation tests only; actual transactions and SQL require integration tests. */
class ScopedEndpointsTest {
    final QuestionService questions = mock(QuestionService.class);
    final QuestionImportService imports = mock(QuestionImportService.class);
    final AiCheckService ai = mock(AiCheckService.class);
    final UiStateStore state = mock(UiStateStore.class);
    final SubjectScope scope = mock(SubjectScope.class);
    final SubjectScope.Access access = new SubjectScope.Access(false, List.of(10L));
    final UsernamePasswordAuthenticationToken principal =
            UsernamePasswordAuthenticationToken.authenticated(7L, null, List.of());

    QuestionBankController bank() {
        when(scope.forActor(7L)).thenReturn(access);
        return new QuestionBankController(questions, imports, ai, state, scope);
    }

    @Test void listWithoutSubjectReceivesAssignedScopeAndGuessedSubjectIsRejected() {
        QuestionBankController controller = bank();
        controller.list(null, null, null, null, null, 0, 20, true, principal);
        verify(questions).listScoped(null, null, null, null, null, 0, 20, true, List.of(10L));
        assertThrows(QBankException.class, () -> controller.list(11L, null, null, null, null, 0, 20, false, principal));
        verifyNoMoreInteractions(questions);
    }

    @Test void guessedQuestionIsCheckedBeforeReadOrWrite() {
        QuestionBankController controller = bank();
        doThrow(QBankException.notFound("RESOURCE_NOT_FOUND", "hidden"))
                .when(scope).requireQuestion(access, 20L);
        assertThrows(QBankException.class, () -> controller.get(20L, principal));
        assertThrows(QBankException.class, () -> controller.revisions(20L, principal));
        assertThrows(QBankException.class, () -> controller.archive(20L, principal));
        assertThrows(QBankException.class, () -> controller.restore(20L, principal));
        assertThrows(QBankException.class, () -> controller.aiCheck(20L, principal));
        assertThrows(QBankException.class, () -> controller.suggestions(20L, principal));
        verifyNoInteractions(questions, ai);
    }

    @Test void catalogAndDashboardDoNotReturnOtherSubjects() {
        when(scope.forActor(7L)).thenReturn(access);
        CatalogService catalog = mock(CatalogService.class);
        when(catalog.subjects(false)).thenReturn(List.of(
                new SubjectView(10L, "INT1000", "A", null, true, null),
                new SubjectView(11L, "INT1001", "B", null, true, null)));
        var controller = new CatalogController(catalog, scope);
        assertEquals(List.of(10L), controller.subjects(false, principal).stream().map(SubjectView::subjectId).toList());
        assertThrows(QBankException.class, () -> controller.topics(11L, principal));
        DashboardService dashboard = mock(DashboardService.class);
        var dash = new DashboardController(dashboard, scope);
        dash.summary(null, principal);
        verify(dashboard).assignedSummary(List.of(10L));
        assertEquals(List.of(), dash.activity(10, principal));
        verify(dashboard, never()).activity(anyLong(), any());
        assertThrows(QBankException.class, () -> dash.summary(11L, principal));
    }

    @Test void aiResourceIsCheckedBeforeCachedTaskOrDecision() {
        when(scope.forActor(7L)).thenReturn(access);
        doThrow(QBankException.notFound("RESOURCE_NOT_FOUND", "hidden")).when(scope).requireTask(access, "bad");
        doThrow(QBankException.notFound("RESOURCE_NOT_FOUND", "hidden")).when(scope).requireSuggestion(access, 42L);
        SuggestionReviewService review = mock(SuggestionReviewService.class);
        var controller = new AiJobController(ai, review, scope);
        assertThrows(QBankException.class, () -> controller.job("bad", principal));
        assertThrows(QBankException.class, () -> controller.suggestions("bad", principal));
        assertThrows(QBankException.class, () -> controller.decide(42L, null, principal));
        verifyNoInteractions(ai, review);
    }
    @Test void oldDraftIsCheckedBeforeReturningAndNewDraftBeforeWriting() {
        QuestionBankController controller = bank();
        QuestionDraft draft = new QuestionDraft(11L, null, null, "private", null, null, null,
                null, null, null, null, null, null);
        when(state.readDraft(7L, "new")).thenReturn(Optional.of(draft));
        doThrow(QBankException.notFound("RESOURCE_NOT_FOUND", "hidden"))
                .when(scope).requireDraft(access, null, 11L);
        assertThrows(QBankException.class, () -> controller.readDraft(null, principal));
        assertThrows(QBankException.class, () -> controller.saveDraft(null, draft, principal));
        verify(state, never()).saveDraft(anyLong(), anyString(), any());
    }

}
