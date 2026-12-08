package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.dto.qbank.AiJobView;
import com.example.be_web_qbank.dto.qbank.AiSuggestionView;
import com.example.be_web_qbank.dto.qbank.QuestionDetail;
import com.example.be_web_qbank.dto.qbank.SuggestionDecisionRequest;
import com.example.be_web_qbank.service.qbank.AiCheckService;
import com.example.be_web_qbank.service.qbank.SuggestionReviewService;
import com.example.be_web_qbank.service.qbank.SubjectScope;
import org.springframework.transaction.annotation.Transactional;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Polling tiến trình AI + duyệt đề xuất cho giao diện.
 *
 * <p>Trạng thái task đọc Redis trước (1 lệnh), quá cũ thì đọc MariaDB và làm mới Redis — giao
 * diện không cần biết Server 2 ở đâu. Duyệt đề xuất thì luôn ghi MariaDB trong 1 transaction
 * (sinh revision mới), vì đây là thay đổi dữ liệu nghiệp vụ, không phải trạng thái UI.</p>
 */
@RestController
@RequestMapping("/web/admin/ai")
// Cùng nhóm quyền với ngân hàng câu hỏi: kiểm định AI và duyệt đề xuất là việc chuyên môn của
// giảng viên, không phải quản trị hệ thống.
@PreAuthorize(WebRoles.STAFF)
public class AiJobController {

    private final AiCheckService aiCheckService;
    private final SuggestionReviewService suggestionReviewService;
    private final SubjectScope subjectScope;

    public AiJobController(AiCheckService aiCheckService,
                           SuggestionReviewService suggestionReviewService, SubjectScope subjectScope) {
        this.aiCheckService = aiCheckService;
        this.suggestionReviewService = suggestionReviewService;
        this.subjectScope = subjectScope;
    }

    /**
     * Lấy adminId từ access token đã xác thực (WebPrincipal), KHÔNG từ query/body: nếu client tự
     * khai adminId thì việc kiểm chủ sở hữu ở service vô nghĩa.
     */
    @GetMapping("/jobs/{taskId}")
    @Transactional(readOnly = true)
    public AiJobView job(@PathVariable("taskId") String taskId, Authentication authentication) {
        subjectScope.requireTask(subjectScope.forActor(WebPrincipal.adminId(authentication)), taskId);
        return aiCheckService.job(taskId, WebPrincipal.adminId(authentication));
    }

    @GetMapping("/jobs/{taskId}/suggestions")
    @Transactional(readOnly = true)
    public List<AiSuggestionView> suggestions(@PathVariable("taskId") String taskId,
                                              Authentication authentication) {
        subjectScope.requireTask(subjectScope.forActor(WebPrincipal.adminId(authentication)), taskId);
        return aiCheckService.suggestions(taskId, WebPrincipal.adminId(authentication));
    }

    /**
     * Chấp nhận / từ chối 1 đề xuất. accepted sinh revision mới và trả về câu hỏi đã cập nhật
     * (kèm version mới) để giao diện không phải tải lại trang.
     */
    @PostMapping("/suggestions/{suggestionId}/decision")
    @Transactional(noRollbackFor = SuggestionReviewService.StaleSuggestionException.class)
    public QuestionDetail decide(@PathVariable("suggestionId") Long suggestionId,
                                 @Valid @RequestBody SuggestionDecisionRequest request,
                                 Authentication authentication) {
        subjectScope.requireSuggestion(subjectScope.forActor(WebPrincipal.adminId(authentication)), suggestionId);
        return suggestionReviewService.decide(suggestionId, request, WebPrincipal.adminId(authentication));
    }
}
