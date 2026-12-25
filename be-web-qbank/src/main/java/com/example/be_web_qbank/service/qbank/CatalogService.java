package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.dto.qbank.IssueTypeView;
import com.example.be_web_qbank.dto.qbank.SubjectView;
import com.example.be_web_qbank.dto.qbank.SubjectCreateRequest;
import com.example.be_web_qbank.dto.qbank.SubjectUpdateRequest;
import com.example.be_web_qbank.dto.qbank.SubjectArchiveRequest;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.ai.IssueType;
import com.example.be_web_qbank.model.jpa.qbank.Subject;
import com.example.be_web_qbank.model.jpa.qbank.Topic;
import com.example.be_web_qbank.dto.qbank.TopicView;
import com.example.be_web_qbank.dto.qbank.TopicUpdateRequest;
import com.example.be_web_qbank.repository.jpa.ai.IssueTypeRepository;
import com.example.be_web_qbank.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_qbank.repository.jpa.qbank.TopicRepository;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Locale;
import java.util.Set;
import java.util.Objects;
import java.util.regex.Pattern;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/** Danh mục cho các bộ lọc của giao diện: môn, chủ đề, loại lỗi. */
@Service
public class CatalogService {

    private final SubjectRepository subjects;
    private final TopicRepository topics;
    private final IssueTypeRepository issueTypes;
    private final UiStateStore uiState;
    private final EntityManager entityManager;

    public CatalogService(SubjectRepository subjects,
                          TopicRepository topics,
                          IssueTypeRepository issueTypes,
                          UiStateStore uiState,
                          EntityManager entityManager) {
        this.subjects = subjects;
        this.topics = topics;
        this.issueTypes = issueTypes;
        this.uiState = uiState;
        this.entityManager = entityManager;
    }

    @Transactional(readOnly = true)
    public List<SubjectView> subjects(boolean includeInactive) {
        return (includeInactive ? subjects.findAllByOrderBySubjectNameAsc()
                : subjects.findByIsActiveTrueOrderBySubjectNameAsc())
                .stream()
                .map(CatalogService::toView)
                .toList();
    }

    // Restrict identifiers without restricting Vietnamese or other Unicode names.
    private static final Pattern CODE = Pattern.compile("[A-Z]{3}[0-9]{4,6}");
    private static final Pattern NAME = Pattern.compile("[\\p{L}\\p{M}\\p{N}][\\p{L}\\p{M}\\p{N} .,\u0027’()&+/#:;–—-]*");

    @Transactional(readOnly = true)
    public SubjectView subject(Long id) {
        return toView(subjects.findById(id).orElseThrow(() -> notFound(id)));
    }

    @Transactional
    public SubjectView createSubject(SubjectCreateRequest request, Long adminId) {
        String code = code(request.subjectCode());
        String name = name(request.subjectName(), 200, "SUBJECT_NAME_INVALID");
        String description = description(request.description());
        List<String> topicNames = createTopicNames(request);
        if (subjects.existsBySubjectCodeIgnoreCase(code)) throw duplicateCode();
        Subject subject = new Subject();
        subject.setSubjectCode(code);
        subject.setSubjectName(name);
        subject.setDescription(description);
        subject.setIsActive(request.active());
        subject.setCreatedBy(adminId);
        subject = subjects.saveAndFlush(subject);
        for (int i = 0; i < topicNames.size(); i++) {
            Topic topic = new Topic();
            topic.setSubjectId(subject.getSubjectId());
            topic.setTopicName(topicNames.get(i));
            topic.setSortOrder(i);
            topics.saveAndFlush(topic);
        }
        entityManager.refresh(subject);
        evictAfterCommit(subject.getSubjectId());
        return toView(subject);
    }

    @Transactional
    public SubjectView updateSubject(Long id, SubjectUpdateRequest request) {
        Subject subject = lockSubject(id);
        assertCurrent(subject, request.expectedUpdatedAt());
        String code = code(request.subjectCode());
        String name = name(request.subjectName(), 200, "SUBJECT_NAME_INVALID");
        String description = description(request.description());
        if (subjects.existsBySubjectCodeIgnoreCaseAndSubjectIdNot(code, id)) throw duplicateCode();
        subject.setSubjectCode(code);
        subject.setSubjectName(name);
        subject.setDescription(description);
        subject.setIsActive(request.active());
        Subject saved = subjects.saveAndFlush(subject);
        entityManager.refresh(saved);
        evictAfterCommit(id);
        return toView(saved);
    }

    @Transactional
    public SubjectView archiveSubject(Long id, SubjectArchiveRequest request) {
        Subject subject = lockSubject(id);
        assertCurrent(subject, request.expectedUpdatedAt());
        subject.setIsActive(false);
        Subject saved = subjects.saveAndFlush(subject);
        entityManager.refresh(saved);
        evictAfterCommit(id);
        return toView(saved);
    }

    private void evictAfterCommit(Long subjectId) {
        uiState.evictDashboardAfterCommit(subjectId);
    }

    private Subject lockSubject(Long id) {
        return subjects.findForQuestionCreate(id).orElseThrow(() -> notFound(id));
    }

    private static void assertCurrent(Subject subject, Instant expected) {
        if (expected == null || !Objects.equals(micros(expected), micros(subject.getUpdatedAt()))) {
            throw QBankException.conflict("SUBJECT_VERSION_CONFLICT", "Môn học đã thay đổi. Hãy tải lại trước khi sửa.");
        }
    }

    private static QBankException notFound(Long id) {
        return QBankException.notFound("SUBJECT_NOT_FOUND", "Không tìm thấy môn học " + id);
    }

    private static QBankException duplicateCode() {
        return QBankException.conflict("SUBJECT_CODE_DUPLICATED", "Mã môn học đã tồn tại.");
    }

    private static String code(String raw) {
        String value = raw == null ? "" : raw;
        if (!CODE.matcher(value).matches()) {
            throw QBankException.badRequest("SUBJECT_CODE_INVALID", "Mã học phần phải gồm 3 chữ cái in hoa và 4–6 chữ số, ví dụ INT3202.");
        }
        return value;
    }

    private static String name(String raw, int max, String errorCode) {
        String value = raw == null ? "" : raw.strip().replaceAll(" +", " ");
        if (value.length() > max || !NAME.matcher(value).matches()) {
            throw QBankException.badRequest(errorCode, "Tên không hợp lệ hoặc vượt quá " + max + " ký tự.");
        }
        return value;
    }

    private static List<String> createTopicNames(SubjectCreateRequest request) {
        // New clients send topics; old clients continue to send firstTopic.
        if (request.topics() == null && request.firstTopic() == null) {
            throw QBankException.badRequest("TOPICS_REQUIRED", "Thiếu danh sách chương.");
        }
        if (request.topics() == null && request.firstTopic().isBlank()) {
            throw QBankException.badRequest("TOPIC_NAME_INVALID", "Tên chương không được để trống.");
        }
        List<String> input = request.topics() != null ? request.topics() : List.of(request.firstTopic());
        if (input.size() > 100) throw QBankException.badRequest("TOPICS_LIMIT", "Tối đa 100 chương.");
        List<String> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : input) {
            // Matches browser trim for ordinary and Unicode space characters. Preserve interior spaces.
            String value = raw == null ? "" : raw.replaceAll("^[\\p{javaWhitespace}\\p{Z}\\uFEFF]+|[\\p{javaWhitespace}\\p{Z}\\uFEFF]+$", "");
            if (value.isEmpty()) continue;
            if (value.length() > 150 || !NAME.matcher(value).matches()) {
                throw QBankException.badRequest("TOPIC_NAME_INVALID", "Tên chương không hợp lệ hoặc vượt quá 150 ký tự.");
            }
            if (!seen.add(value.toLowerCase(Locale.ROOT))) {
                throw QBankException.badRequest("TOPIC_NAME_DUPLICATED", "Tên chương bị trùng.");
            }
            result.add(value);
        }
        if (result.isEmpty()) throw QBankException.badRequest("TOPIC_NAME_REQUIRED", "Cần ít nhất một chương.");
        return result;
    }

    private static String description(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String value = raw.strip();
        if (value.length() > 500 || value.codePoints().anyMatch(c -> Character.isISOControl(c) && c != '\n' && c != '\r' && c != '\t')) {
            throw QBankException.badRequest("SUBJECT_DESCRIPTION_INVALID", "Mô tả không hợp lệ hoặc vượt quá 500 ký tự.");
        }
        return value;
    }

    private static Instant micros(Instant value) {
        return value == null ? null : value.truncatedTo(ChronoUnit.MICROS);
    }

    private static SubjectView toView(Subject subject) {
        return new SubjectView(subject.getSubjectId(), subject.getSubjectCode(), subject.getSubjectName(),
                subject.getDescription(), Boolean.TRUE.equals(subject.getIsActive()), micros(subject.getUpdatedAt()));
    }

    @Transactional
    public TopicView updateTopic(Long subjectId, Long topicId, TopicUpdateRequest request) {
        // Serialize catalog writes within a subject without changing the schema or question references.
        lockSubject(subjectId);
        Topic topic = topics.findBySubjectIdAndTopicId(subjectId, topicId)
                .orElseThrow(() -> QBankException.notFound("TOPIC_NOT_FOUND", "Không tìm thấy chương trong môn học."));
        if (!Objects.equals(topic.getTopicName(), request.expectedName())) {
            throw QBankException.conflict("TOPIC_VERSION_CONFLICT", "Chương đã thay đổi. Hãy tải lại trước khi sửa.");
        }
        String value = request.topicName() == null ? "" : request.topicName()
                .replaceAll("^[\\p{javaWhitespace}\\p{Z}\\uFEFF]+|[\\p{javaWhitespace}\\p{Z}\\uFEFF]+$", "");
        if (value.length() > 150 || !NAME.matcher(value).matches()) {
            throw QBankException.badRequest("TOPIC_NAME_INVALID", "Tên chương không hợp lệ hoặc vượt quá 150 ký tự.");
        }
        boolean duplicate = topics.findBySubjectIdOrderBySortOrderAscTopicNameAsc(subjectId).stream()
                .anyMatch(other -> !Objects.equals(other.getTopicId(), topicId)
                        && other.getTopicName().strip().equalsIgnoreCase(value));
        if (duplicate) throw QBankException.conflict("TOPIC_NAME_DUPLICATED", "Tên chương bị trùng.");
        topic.setTopicName(value);
        Topic saved = topics.saveAndFlush(topic);
        evictAfterCommit(subjectId);
        return new TopicView(saved.getTopicId(), saved.getSubjectId(), saved.getParentId(),
                saved.getTopicName(), saved.getSortOrder());
    }

    @Transactional(readOnly = true)
    public List<TopicView> topics(Long subjectId) {
        return topics.findBySubjectIdOrderBySortOrderAscTopicNameAsc(subjectId).stream()
                .map(t -> new TopicView(t.getTopicId(), t.getSubjectId(), t.getParentId(),
                        t.getTopicName(), t.getSortOrder()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<IssueTypeView> issueTypes() {
        Map<String, IssueTypeView> canonicalViews = new LinkedHashMap<>();
        Set<String> canonicalSources = new HashSet<>();
        for (IssueType issueType : issueTypes.findAllByOrderBySortOrderAsc()) {
            String storedCode = issueType.getIssueType();
            String code = IssueTypeTaxonomy.canonicalCode(storedCode);
            if (code == null || code.isBlank()) {
                continue;
            }

            boolean canonicalSource = code.equals(storedCode.trim().toLowerCase(Locale.ROOT));
            if (canonicalViews.containsKey(code)
                    && (!canonicalSource || canonicalSources.contains(code))) {
                continue;
            }
            canonicalViews.put(code, new IssueTypeView(
                    code,
                    IssueTypeTaxonomy.displayLabel(code, issueType.getLabelVi()),
                    IssueTypeTaxonomy.isEvaluated(code, issueType.getIsEvaluated()),
                    issueType.getSortOrder()));
            if (canonicalSource) {
                canonicalSources.add(code);
            }
        }
        return canonicalViews.values().stream()
                .sorted(Comparator.comparing(IssueTypeView::sortOrder,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }
}
