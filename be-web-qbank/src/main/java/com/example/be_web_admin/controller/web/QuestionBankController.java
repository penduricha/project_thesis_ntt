package com.example.be_web_admin.controller.web;

import com.example.be_web_admin.dto.qbank.AiJobView;
import com.example.be_web_admin.dto.qbank.AiSuggestionView;
import com.example.be_web_admin.dto.qbank.CreateQuestionRequest;
import com.example.be_web_admin.dto.qbank.ImportQuestionsRequest;
import com.example.be_web_admin.dto.qbank.ImportQuestionsResult;
import com.example.be_web_admin.dto.qbank.PageResponse;
import com.example.be_web_admin.dto.qbank.QuestionDetail;
import com.example.be_web_admin.dto.qbank.QuestionDraft;
import com.example.be_web_admin.dto.qbank.QuestionListItem;
import com.example.be_web_admin.dto.qbank.RevisionView;
import com.example.be_web_admin.dto.qbank.UpdateQuestionRequest;
import com.example.be_web_admin.service.qbank.AiCheckService;
import com.example.be_web_admin.service.qbank.QuestionService;
import com.example.be_web_admin.service.qbank.QuestionImportService;
import com.example.be_web_admin.service.qbank.UiStateStore;
import com.example.be_web_admin.service.qbank.SubjectScope;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/**
 * API ngân hàng câu hỏi cho Vue (màn Ngân hàng câu hỏi + form tạo/sửa + modal kiểm định AI).
 * Đường dẫn đầy đủ: /api/web/admin/questions/...
 */
@RestController
@RequestMapping("/web/admin/questions")
// Cấp class: ADMIN + LECTURER đều làm việc với ngân hàng câu hỏi (xem, soạn, lưu trữ, kiểm định AI).
// Không có endpoint nào ở đây dành riêng cho quản trị hệ thống.
@PreAuthorize(WebRoles.STAFF)
public class QuestionBankController {

    private final QuestionService questionService;
    private final QuestionImportService questionImportService;
    private final AiCheckService aiCheckService;
    private final UiStateStore uiState;
    private final SubjectScope subjectScope;

    public QuestionBankController(QuestionService questionService,
                                  QuestionImportService questionImportService,
                                  AiCheckService aiCheckService,
                                  UiStateStore uiState,
                                  SubjectScope subjectScope) {
        this.questionService = questionService;
        this.questionImportService = questionImportService;
        this.aiCheckService = aiCheckService;
        this.uiState = uiState;
        this.subjectScope = subjectScope;
    }

    /** Danh sách có lọc + phân trang; sắp xếp mặc định theo updated_at giảm dần. */
    @GetMapping
    @Transactional
    public PageResponse<QuestionListItem> list(
            @RequestParam(name = "subjectId", required = false) Long subjectId,
            @RequestParam(name = "topicId", required = false) Long topicId,
            @RequestParam(name = "status", required = false) String status,
            @RequestParam(name = "validationStatus", required = false) String validationStatus,
            @RequestParam(name = "q", required = false) String keyword,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @RequestParam(name = "size", defaultValue = "20") int size,
            // includeOptions=true: trả kèm 4 phương án + đáp án đúng để màn danh sách
            // không phải gọi GET /questions/{id} cho từng câu (tránh N+1).
            @RequestParam(name = "includeOptions", defaultValue = "false") boolean includeOptions,
            Authentication authentication) {
        var access = subjectScope.forActor(WebPrincipal.adminId(authentication));
        if (subjectId != null) access.requireSubject(subjectId);
        return questionService.listScoped(subjectId, topicId, status, validationStatus, keyword,
                page, size, includeOptions, access.admin() ? null : access.subjectIds());
    }

    @GetMapping("/{questionId}")
    @Transactional
    public QuestionDetail get(@PathVariable("questionId") Long questionId, Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.get(questionId);
    }

    /** Lịch sử sửa (append-only) — dùng cho tab "Lịch sử" trong màn chi tiết. */
    @GetMapping("/{questionId}/revisions")
    @Transactional
    public List<RevisionView> revisions(@PathVariable("questionId") Long questionId, Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.revisions(questionId).stream()
                .map(r -> new RevisionView(r.getRevisionId(), r.getRevNo(),
                        r.getChangeSource() == null ? null : r.getChangeSource().dbValue(),
                        r.getChangeNote(), r.getChangedBy(), r.getChangedAt()))
                .toList();
    }

    @PostMapping
    @Transactional
    public ResponseEntity<QuestionDetail> create(@Valid @RequestBody CreateQuestionRequest request,
                                                 Authentication authentication) {
        QuestionDetail created = questionService.create(request, WebPrincipal.adminId(authentication));
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    /** Import dữ liệu file đã chuẩn hóa, theo môn/chương được chọn. */
    @PostMapping("/import")
    public ImportQuestionsResult importQuestions(@Valid @RequestBody ImportQuestionsRequest request,
                                                  Authentication authentication) {
        return questionImportService.importQuestions(request, WebPrincipal.adminId(authentication));
    }

    @PutMapping("/{questionId}")
    @Transactional
    public QuestionDetail update(@PathVariable("questionId") Long questionId,
                                 @Valid @RequestBody UpdateQuestionRequest request,
                                 Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.update(questionId, request, WebPrincipal.adminId(authentication));
    }

    /** Xoá mềm (archive) — không DELETE cứng vì task AI / mẫu eval còn FK RESTRICT. */
    @DeleteMapping("/{questionId}")
    @Transactional
    public QuestionDetail archive(@PathVariable("questionId") Long questionId,
                                  Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.archive(questionId, WebPrincipal.adminId(authentication));
    }

    /**
     * Khôi phục câu hỏi đã lưu trữ. Dùng POST (không phải PUT /{id}) vì đây là hành động chuyển
     * trạng thái, không phải sửa nội dung: PUT yêu cầu gửi cả expectedVersion + toàn bộ nội dung,
     * và update() cố ý chặn câu đã lưu trữ nên không thể tái dùng.
     */
    @PostMapping("/{questionId}/restore")
    @Transactional
    public QuestionDetail restore(@PathVariable("questionId") Long questionId,
                                  Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.restore(questionId, WebPrincipal.adminId(authentication));
    }

    /** Đề xuất của lần kiểm định gần nhất — dữ liệu cho bảng duyệt. */
    @GetMapping("/{questionId}/ai-suggestions")
    @Transactional
    public List<AiSuggestionView> suggestions(@PathVariable("questionId") Long questionId, Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.latestSuggestions(questionId, WebPrincipal.adminId(authentication));
    }

    /** Gửi kiểm định AI: 202 Accepted + taskId để Vue poll GET /web/admin/ai/jobs/{taskId}. */
    @PostMapping("/{questionId}/ai-check")
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ResponseEntity<AiJobView> aiCheck(@PathVariable("questionId") Long questionId,
                                             Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        AiJobView view = aiCheckService.submit(questionId, WebPrincipal.adminId(authentication));
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(view);
    }

    // ------------------------------------------------------------------ Nháp form (Redis)

    @GetMapping("/draft")
    @Transactional
    public ResponseEntity<QuestionDraft> readDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                                   Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        var access = subjectScope.forActor(adminId);
        if (questionId != null) subjectScope.requireQuestion(access, questionId);
        return uiState.readDraft(adminId, draftKey(questionId))
                .map(draft -> { subjectScope.requireDraft(access, questionId, draft.subjectId()); return draft; })
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping("/draft")
    @Transactional
    public QuestionDraft saveDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                   @RequestBody QuestionDraft draft,
                                   Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        var access = subjectScope.forActor(adminId);
        subjectScope.requireDraft(access, questionId, draft.subjectId());
        QuestionDraft stamped = new QuestionDraft(draft.subjectId(), draft.topicId(), draft.title(), draft.stem(),
                draft.optionA(), draft.optionB(), draft.optionC(), draft.optionD(), draft.correctLabel(),
                draft.contentFormat(), draft.generalFeedback(), draft.difficulty(), Instant.now());
        uiState.saveDraft(adminId, draftKey(questionId), stamped);
        return stamped;
    }

    @DeleteMapping("/draft")
    @Transactional
    public ResponseEntity<Void> deleteDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                            Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        var access = subjectScope.forActor(adminId);
        if (questionId != null) subjectScope.requireQuestion(access, questionId);
        uiState.deleteDraft(adminId, draftKey(questionId));
        return ResponseEntity.noContent().build();
    }

    private static String draftKey(Long questionId) {
        return questionId == null ? "new" : String.valueOf(questionId);
    }
}
