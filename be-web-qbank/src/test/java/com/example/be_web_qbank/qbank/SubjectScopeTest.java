package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.model.jpa.ai.AiTask;
import com.example.be_web_qbank.model.jpa.qbank.Question;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.jpa.ai.AiSuggestionRepository;
import com.example.be_web_qbank.repository.jpa.ai.AiTaskRepository;
import com.example.be_web_qbank.repository.jpa.qbank.QuestionRepository;
import com.example.be_web_qbank.service.qbank.SubjectAssignmentService;
import com.example.be_web_qbank.service.qbank.SubjectScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SubjectScopeTest {
    final AdminRepository admins = mock(AdminRepository.class);
    final SubjectAssignmentService assignments = mock(SubjectAssignmentService.class);
    final QuestionRepository questions = mock(QuestionRepository.class);
    final AiTaskRepository tasks = mock(AiTaskRepository.class);
    final AiSuggestionRepository suggestions = mock(AiSuggestionRepository.class);
    final SubjectScope scope = new SubjectScope(admins, assignments, questions, tasks, suggestions);

    @AfterEach void clean() { TransactionSynchronizationManager.setActualTransactionActive(false); }

    @Test void requiresTransactionAndFailsClosedForMissingOrLockedAccount() {
        assertThrows(IllegalStateException.class, () -> scope.forActor(1L));
        TransactionSynchronizationManager.setActualTransactionActive(true);
        assertThrows(QBankException.class, () -> scope.forActor(1L));
        Admin disabled = new Admin(); disabled.setRole(Role.LECTURER); disabled.setAccountStatus(AccountStatus.LOCKED);
        when(admins.findForScopeAccess(1L)).thenReturn(disabled);
        assertThrows(QBankException.class, () -> scope.forActor(1L));
        verifyNoInteractions(assignments);
    }

    @Test void assignedScopeAppliesToQuestionTaskSuggestionAndDraft() {
        TransactionSynchronizationManager.setActualTransactionActive(true);
        Admin lecturer = new Admin(); lecturer.setRole(Role.LECTURER); lecturer.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findForScopeAccess(7L)).thenReturn(lecturer);
        when(assignments.assignedSubjectIds(7L)).thenReturn(List.of(10L));
        var access = scope.forActor(7L);
        access.requireSubject(10L);
        assertThrows(QBankException.class, () -> access.requireSubject(11L));
        Question allowed = new Question(); allowed.setSubjectId(10L);
        Question denied = new Question(); denied.setSubjectId(11L);
        when(questions.findById(1L)).thenReturn(Optional.of(allowed));
        when(questions.findById(2L)).thenReturn(Optional.of(denied));
        assertEquals(10L, scope.requireQuestion(access, 1L));
        assertThrows(QBankException.class, () -> scope.requireQuestion(access, 2L));
        AiTask task = new AiTask(); task.setQuestionId(2L);
        when(tasks.findById("task")).thenReturn(Optional.of(task));
        when(suggestions.findTaskIdBySuggestionId(3L)).thenReturn(Optional.of("task"));
        assertThrows(QBankException.class, () -> scope.requireTask(access, "task"));
        assertThrows(QBankException.class, () -> scope.requireSuggestion(access, 3L));
        assertThrows(QBankException.class, () -> scope.requireDraft(access, null, null));
        assertThrows(QBankException.class, () -> scope.requireDraft(access, 1L, 11L));
        scope.requireDraft(access, null, 10L);
        scope.requireDraft(access, 1L, 10L);
    }

    @Test void noAssignmentsIsNotAllAndAdminDoesNotNeedAssignmentTable() {
        TransactionSynchronizationManager.setActualTransactionActive(true);
        Admin lecturer = new Admin(); lecturer.setRole(Role.LECTURER); lecturer.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findForScopeAccess(7L)).thenReturn(lecturer);
        when(assignments.assignedSubjectIds(7L)).thenReturn(List.of());
        assertThrows(QBankException.class, () -> scope.forActor(7L).requireSubject(10L));
        Admin admin = new Admin(); admin.setRole(Role.ADMIN); admin.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findForScopeAccess(1L)).thenReturn(admin);
        var access = scope.forActor(1L);
        assertTrue(access.admin()); access.requireSubject(999L);
        verify(assignments, never()).assignedSubjectIds(1L);
    }
    @Test void freshLookupObservesRevocationAndRejectsTasksWithoutQuestion() {
        TransactionSynchronizationManager.setActualTransactionActive(true);
        Admin lecturer = new Admin(); lecturer.setRole(Role.LECTURER); lecturer.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findForScopeAccess(7L)).thenReturn(lecturer);
        when(assignments.assignedSubjectIds(7L)).thenReturn(List.of(10L), List.of());
        scope.forActor(7L).requireSubject(10L);
        var revoked = scope.forActor(7L);
        assertThrows(QBankException.class, () -> revoked.requireSubject(10L));
        when(tasks.findById("search")).thenReturn(Optional.of(new AiTask()));
        assertThrows(QBankException.class, () -> scope.requireTask(revoked, "search"));
        verify(assignments, times(2)).assignedSubjectIds(7L);
    }

}
