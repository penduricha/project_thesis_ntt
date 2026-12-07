package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.model.jpa.ai.AiTask;
import com.example.be_web_qbank.model.jpa.qbank.Question;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.jpa.ai.AiSuggestionRepository;
import com.example.be_web_qbank.repository.jpa.ai.AiTaskRepository;
import com.example.be_web_qbank.repository.jpa.qbank.QuestionRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.Objects;

/**
 * A request's database-backed subject scope. The caller MUST hold a transaction
 * throughout the guarded operation. Its shared account-row lock serializes
 * grants/revocations and role changes against in-flight operations. No scope is
 * inferred from UI or a JWT role claim.
 */
@Component
public class SubjectScope {
    private final AdminRepository admins;
    private final SubjectAssignmentService assignments;
    private final QuestionRepository questions;
    private final AiTaskRepository tasks;
    private final AiSuggestionRepository suggestions;

    public SubjectScope(AdminRepository admins, SubjectAssignmentService assignments,
                        QuestionRepository questions, AiTaskRepository tasks,
                        AiSuggestionRepository suggestions) {
        this.admins = admins;
        this.assignments = assignments;
        this.questions = questions;
        this.tasks = tasks;
        this.suggestions = suggestions;
    }

    public Access forActor(Long adminId) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Subject scope requires an enclosing transaction");
        }
        Admin admin = adminId == null ? null : admins.findForScopeAccess(adminId);
        if (admin == null || !admin.isLoginAllowed() || admin.getRole() == null) {
            throw QBankException.notFound("SCOPE_NOT_FOUND", "Không tìm thấy phạm vi truy cập.");
        }
        if (admin.getRole() == Role.ADMIN) return new Access(true, List.of());
        if (admin.getRole() != Role.LECTURER) {
            throw QBankException.notFound("SCOPE_NOT_FOUND", "Không tìm thấy phạm vi truy cập.");
        }
        return new Access(false, List.copyOf(assignments.assignedSubjectIds(adminId)));
    }

    public record Access(boolean admin, List<Long> subjectIds) {
        public void requireSubject(Long subjectId) {
            if (!admin && (subjectId == null || !subjectIds.contains(subjectId))) throw hidden();
        }
    }

    public Long requireQuestion(Access access, Long questionId) {
        if (questionId == null) throw hidden();
        Question question = questions.findById(questionId).orElseThrow(SubjectScope::hidden);
        access.requireSubject(question.getSubjectId());
        return question.getSubjectId();
    }

    public void requireTask(Access access, String taskId) {
        if (access.admin()) return; // preserve existing admin ownership/resource handling
        AiTask task = tasks.findById(taskId).orElseThrow(SubjectScope::hidden);
        requireQuestion(access, task.getQuestionId());
    }

    public void requireSuggestion(Access access, Long suggestionId) {
        if (access.admin()) return;
        String taskId = suggestions.findTaskIdBySuggestionId(suggestionId).orElseThrow(SubjectScope::hidden);
        requireTask(access, taskId);
    }

    public void requireDraft(Access access, Long questionId, Long draftSubjectId) {
        if (access.admin()) return;
        if (questionId == null) {
            access.requireSubject(draftSubjectId);
        } else {
            Long subjectId = requireQuestion(access, questionId);
            if (!Objects.equals(subjectId, draftSubjectId)) throw hidden();
        }
    }

    private static QBankException hidden() {
        return QBankException.notFound("RESOURCE_NOT_FOUND", "Không tìm thấy tài nguyên.");
    }
}
