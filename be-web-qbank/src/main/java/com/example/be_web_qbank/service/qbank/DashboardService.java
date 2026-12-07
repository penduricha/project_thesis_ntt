package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.dto.qbank.ActivityItem;
import com.example.be_web_qbank.dto.qbank.DashboardSummary;
import com.example.be_web_qbank.enums.ai.SuggestionDecisionD;
import com.example.be_web_qbank.enums.ai.TaskStatusD;
import com.example.be_web_qbank.enums.qbank.QuestionStatusD;
import com.example.be_web_qbank.repository.jpa.ai.AiSuggestionRepository;
import com.example.be_web_qbank.repository.jpa.ai.AiTaskRepository;
import com.example.be_web_qbank.repository.jpa.qbank.QuestionRepository;
import com.example.be_web_qbank.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_qbank.repository.jpa.qbank.ValidationStatusCount;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Số liệu Dashboard. Cache-aside 30 giây ở Redis: màn hình gọi 1 request thay vì 6 lần COUNT,
 * và mọi thao tác ghi đều chủ động xoá cache (UiStateStore.evictDashboard).
 */
@Service
public class DashboardService {

    private static final List<TaskStatusD> RUNNING = List.of(TaskStatusD.PENDING, TaskStatusD.RUNNING);
    private static final int DEFAULT_ACTIVITY_LIMIT = 10;

    private final QuestionRepository questions;
    private final SubjectRepository subjects;
    private final AiSuggestionRepository suggestions;
    private final AiTaskRepository tasks;
    private final UiStateStore uiState;

    public DashboardService(QuestionRepository questions,
                            SubjectRepository subjects,
                            AiSuggestionRepository suggestions,
                            AiTaskRepository tasks,
                            UiStateStore uiState) {
        this.questions = questions;
        this.subjects = subjects;
        this.suggestions = suggestions;
        this.tasks = tasks;
        this.uiState = uiState;
    }

    @Transactional(readOnly = true)
    public DashboardSummary summary(Long subjectId) {
        Optional<DashboardSummary> cached = uiState.readDashboard(subjectId);
        if (cached.isPresent()) {
            return cached.get();
        }
        DashboardSummary fresh = compute(subjectId);
        uiState.writeDashboard(subjectId, fresh);
        return fresh;
    }

    /** Compute only assigned subjects; never reuse the global/shared dashboard cache. */
    @Transactional(readOnly = true)
    public DashboardSummary assignedSummary(List<Long> subjectIds) {
        long active = 0, archived = 0, updated = 0, pending = 0, running = 0, subjectCount = 0;
        Map<String, Long> byValidation = new LinkedHashMap<>();
        for (Long id : subjectIds) {
            DashboardSummary item = compute(id);
            active += item.totalActive(); archived += item.totalArchived();
            updated += item.updatedLast7Days(); pending += item.pendingSuggestions();
            running += item.runningTasks(); subjectCount += item.subjectCount();
            item.byValidation().forEach((key, count) -> byValidation.merge(key, count, Long::sum));
        }
        return new DashboardSummary("assigned", active, archived, byValidation, updated, pending,
                running, subjectCount, Instant.now(), false);
    }

    public List<ActivityItem> activity(Long adminId, Integer limit) {
        int size = limit == null ? DEFAULT_ACTIVITY_LIMIT : Math.min(Math.max(1, limit), 50);
        return uiState.readActivity(adminId, size);
    }

    private DashboardSummary compute(Long subjectId) {
        long active = subjectId == null
                ? questions.countByStatus(QuestionStatusD.ACTIVE)
                : questions.countBySubjectIdAndStatus(subjectId, QuestionStatusD.ACTIVE);
        long archived = subjectId == null
                ? questions.countByStatus(QuestionStatusD.ARCHIVED)
                : questions.countBySubjectIdAndStatus(subjectId, QuestionStatusD.ARCHIVED);

        List<ValidationStatusCount> counts = subjectId == null
                ? questions.countGroupByValidationStatus()
                : questions.countGroupByValidationStatus(subjectId);
        Map<String, Long> byValidation = new LinkedHashMap<>();
        for (ValidationStatusCount row : counts) {
            byValidation.put(row.getStatus().dbValue(), row.getTotal());
        }

        Instant since = Instant.now().minus(7, ChronoUnit.DAYS);
        long updatedLast7Days = subjectId == null
                ? questions.countByStatusAndUpdatedAtGreaterThanEqual(QuestionStatusD.ACTIVE, since)
                : questions.countBySubjectIdAndStatusAndUpdatedAtGreaterThanEqual(subjectId, QuestionStatusD.ACTIVE, since);
        long pending = subjectId == null
                ? suggestions.countByDecision(SuggestionDecisionD.PENDING)
                : suggestions.countByDecisionForSubject(subjectId, SuggestionDecisionD.PENDING);

        return new DashboardSummary(
                uiState.scope(subjectId),
                active,
                archived,
                byValidation,
                updatedLast7Days,
                pending,
                subjectId == null ? tasks.countByStatusIn(RUNNING) : tasks.countRunningForSubject(subjectId, RUNNING),
                subjectId == null ? subjects.countByIsActiveTrue() : (subjects.existsBySubjectIdAndIsActiveTrue(subjectId) ? 1 : 0),
                Instant.now(),
                false);
    }
}
