package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.dto.qbank.AiJobView;
import com.example.be_web_qbank.dto.qbank.AiSuggestionView;
import com.example.be_web_qbank.dto.qbank.CreateQuestionRequest;
import com.example.be_web_qbank.dto.qbank.ImportQuestionsRequest;
import com.example.be_web_qbank.dto.qbank.ImportQuestionsResult;
import com.example.be_web_qbank.dto.qbank.PageResponse;
import com.example.be_web_qbank.dto.qbank.QuestionDetail;
import com.example.be_web_qbank.dto.qbank.QuestionDraft;
import com.example.be_web_qbank.dto.qbank.QuestionListItem;
import com.example.be_web_qbank.dto.qbank.RevisionView;
import com.example.be_web_qbank.dto.qbank.UpdateQuestionRequest;
import com.example.be_web_qbank.service.qbank.AiCheckService;
import com.example.be_web_qbank.service.qbank.QuestionService;
import com.example.be_web_qbank.service.qbank.QuestionImportService;
import com.example.be_web_qbank.service.qbank.UiStateStore;
import com.example.be_web_qbank.service.qbank.SubjectScope;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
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
import java.util.function.Supplier;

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
    private final TransactionTemplate readTx;

    public QuestionBankController(QuestionService questionService,
                                  QuestionImportService questionImportService,
                                  AiCheckService aiCheckService,
                                  UiStateStore uiState,
                                  SubjectScope subjectScope) {
        this(questionService, questionImportService, aiCheckService, uiState, subjectScope,
                (TransactionTemplate) null);
    }

    @Autowired
    public QuestionBankController(QuestionService questionService,
                                  QuestionImportService questionImportService,
                                  AiCheckService aiCheckService,
                                  UiStateStore uiState,
                                  SubjectScope subjectScope,
                                  ObjectProvider<PlatformTransactionManager> txManagerProvider) {
        this(questionService, questionImportService, aiCheckService, uiState, subjectScope,
                buildReadTx(txManagerProvider == null ? null : txManagerProvider.getIfAvailable()));
    }

    private QuestionBankController(QuestionService questionService,
                                   QuestionImportService questionImportService,
                                   AiCheckService aiCheckService,
                                   UiStateStore uiState,
                                   SubjectScope subjectScope,
                                   TransactionTemplate readTx) {
        this.questionService = questionService;
        this.questionImportService = questionImportService;
        this.aiCheckService = aiCheckService;
        this.uiState = uiState;
        this.subjectScope = subjectScope;
        this.readTx = readTx;
    }

    private static TransactionTemplate buildReadTx(PlatformTransactionManager txManager) {
        if (txManager == null) {
            return null;
        }
        TransactionTemplate template = new TransactionTemplate(txManager);
        template.setReadOnly(true);
        template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        return template;
    }

    /** Danh sách có lọc + phân trang; sắp xếp mặc định theo updated_at giảm dần. */
    @GetMapping
    @Transactional(readOnly = true)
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
    @Transactional(readOnly = true)
    public QuestionDetail get(@PathVariable("questionId") Long questionId, Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.get(questionId);
    }

    /** Lịch sử sửa (append-only) — dùng cho tab "Lịch sử" trong màn chi tiết. */
    @GetMapping("/{questionId}/revisions")
    @Transactional(readOnly = true)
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
    @Transactional(readOnly = true)
    public List<AiSuggestionView> suggestions(@PathVariable("questionId") Long questionId, Authentication authentication) {
        subjectScope.requireQuestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), questionId);
        return questionService.latestSuggestions(questionId, WebPrincipal.adminId(authentication));
    }

    /**
     * Gửi kiểm định AI: 202 Accepted + taskId để Vue poll GET /web/admin/ai/jobs/{taskId}.
     *
     * <p>KHÔNG gắn {@code @Transactional} lên toàn bộ method: bước kiểm tra {@link SubjectScope}
     * chạy trong transaction chỉ-đọc ngắn ({@link #readTx}) rồi nhả kết nối HikariCP NGAY trước
     * khi gọi HTTP sang Server 2 (read timeout 20s). Polling job/suggestion vẫn kiểm tra lại
     * phạm vi môn và chủ sở hữu trên từng request.</p>
     */
    @PostMapping("/{questionId}/ai-check")
    public ResponseEntity<AiJobView> aiCheck(@PathVariable("questionId") Long questionId,
                                             Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        runInReadTx(() -> subjectScope.requireQuestion(subjectScope.forActor(adminId), questionId));
        AiJobView view = aiCheckService.submit(questionId, adminId);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(view);
    }

    // ------------------------------------------------------------------ Nháp form (Redis)

    @GetMapping("/draft")
    public ResponseEntity<QuestionDraft> readDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                                   Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        var access = callInReadTx(() -> {
            var resolved = subjectScope.forActor(adminId);
            if (questionId != null) subjectScope.requireQuestion(resolved, questionId);
            return resolved;
        });
        return uiState.readDraft(adminId, draftKey(questionId))
                .map(draft -> {
                    if (questionId != null && !access.admin()) {
                        runInReadTx(() -> subjectScope.requireDraft(access, questionId, draft.subjectId()));
                    } else {
                        subjectScope.requireDraft(access, questionId, draft.subjectId());
                    }
                    return draft;
                })
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping("/draft")
    public QuestionDraft saveDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                   @RequestBody QuestionDraft draft,
                                   Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        runInReadTx(() -> {
            var access = subjectScope.forActor(adminId);
            subjectScope.requireDraft(access, questionId, draft.subjectId());
        });
        QuestionDraft stamped = new QuestionDraft(draft.subjectId(), draft.topicId(), draft.title(), draft.stem(),
                draft.optionA(), draft.optionB(), draft.optionC(), draft.optionD(), draft.correctLabel(),
                draft.contentFormat(), draft.generalFeedback(), draft.difficulty(), Instant.now());
        uiState.saveDraft(adminId, draftKey(questionId), stamped);
        return stamped;
    }

    @DeleteMapping("/draft")
    public ResponseEntity<Void> deleteDraft(@RequestParam(name = "questionId", required = false) Long questionId,
                                            Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        runInReadTx(() -> {
            var access = subjectScope.forActor(adminId);
            if (questionId != null) subjectScope.requireQuestion(access, questionId);
        });
        uiState.deleteDraft(adminId, draftKey(questionId));
        return ResponseEntity.noContent().build();
    }

    private void runInReadTx(Runnable action) {
        if (readTx == null) {
            action.run();
            return;
        }
        readTx.executeWithoutResult(status -> action.run());
    }

    private <T> T callInReadTx(Supplier<T> supplier) {
        if (readTx == null) {
            return supplier.get();
        }
        return readTx.execute(status -> supplier.get());
    }

    private static String draftKey(Long questionId) {
        return questionId == null ? "new" : String.valueOf(questionId);
    }
}
