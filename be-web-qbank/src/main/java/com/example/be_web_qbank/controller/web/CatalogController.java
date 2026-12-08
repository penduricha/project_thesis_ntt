package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.dto.qbank.IssueTypeView;
import com.example.be_web_qbank.dto.qbank.SubjectView;
import com.example.be_web_qbank.dto.qbank.SubjectCreateRequest;
import com.example.be_web_qbank.dto.qbank.SubjectUpdateRequest;
import com.example.be_web_qbank.dto.qbank.SubjectArchiveRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import com.example.be_web_qbank.dto.qbank.TopicView;
import com.example.be_web_qbank.dto.qbank.TopicUpdateRequest;
import com.example.be_web_qbank.service.qbank.CatalogService;
import com.example.be_web_qbank.service.qbank.SubjectScope;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Danh mục cho bộ lọc giao diện: môn học, cây chủ đề, loại lỗi. */
@RestController
@RequestMapping("/web/admin/catalog")
public class CatalogController {

    private final CatalogService catalogService;
    private final SubjectScope subjectScope;

    public CatalogController(CatalogService catalogService, SubjectScope subjectScope) {
        this.catalogService = catalogService;
        this.subjectScope = subjectScope;
    }

    @GetMapping("/subjects")
    @Transactional(readOnly = true)
    public List<SubjectView> subjects(@RequestParam(name = "includeInactive", defaultValue = "false") boolean includeInactive,
                                      Authentication authentication) {
        var access = subjectScope.forActor(WebPrincipal.adminId(authentication));
        return catalogService.subjects(includeInactive).stream()
                .filter(subject -> access.admin() || access.subjectIds().contains(subject.subjectId())).toList();
    }

    @GetMapping("/subjects/{subjectId}")
    @Transactional(readOnly = true)
    public SubjectView subject(@PathVariable("subjectId") Long subjectId, Authentication authentication) {
        subjectScope.forActor(WebPrincipal.adminId(authentication)).requireSubject(subjectId);
        return catalogService.subject(subjectId);
    }

    @PostMapping("/subjects")
    @PreAuthorize(WebRoles.ADMIN)
    @ResponseStatus(HttpStatus.CREATED)
    public SubjectView createSubject(@Valid @RequestBody SubjectCreateRequest request, Authentication authentication) {
        return catalogService.createSubject(request, WebPrincipal.adminId(authentication));
    }

    @PutMapping("/subjects/{subjectId}")
    @PreAuthorize(WebRoles.ADMIN)
    public SubjectView updateSubject(@PathVariable("subjectId") Long subjectId,
                                     @Valid @RequestBody SubjectUpdateRequest request) {
        return catalogService.updateSubject(subjectId, request);
    }

    /** Soft-delete: keep topics, questions, revisions and other references. */
    @DeleteMapping("/subjects/{subjectId}")
    @PreAuthorize(WebRoles.ADMIN)
    public SubjectView archiveSubject(@PathVariable("subjectId") Long subjectId,
                                      @Valid @RequestBody SubjectArchiveRequest request) {
        return catalogService.archiveSubject(subjectId, request);
    }

    @GetMapping("/subjects/{subjectId}/topics")
    @Transactional(readOnly = true)
    public List<TopicView> topics(@PathVariable("subjectId") Long subjectId, Authentication authentication) {
        subjectScope.forActor(WebPrincipal.adminId(authentication)).requireSubject(subjectId);
        return catalogService.topics(subjectId);
    }

    /** Rename a single topic; IDs and question references are preserved. */
    @PutMapping("/subjects/{subjectId}/topics/{topicId}")
    @PreAuthorize(WebRoles.ADMIN)
    public TopicView updateTopic(@PathVariable("subjectId") Long subjectId,
                                 @PathVariable("topicId") Long topicId,
                                 @Valid @RequestBody TopicUpdateRequest request) {
        return catalogService.updateTopic(subjectId, topicId, request);
    }

    /** Danh mục nhãn lỗi chỉ-đọc: ADMIN và LECTURER đều cần khi duyệt đề xuất AI (SecurityConfig vẫn giữ rào chắn tạm cho tới khi hoàn tất audit). */
    @GetMapping("/issue-types")
    @PreAuthorize(WebRoles.STAFF)
    @Transactional(readOnly = true)
    public List<IssueTypeView> issueTypes() {
        return catalogService.issueTypes();
    }
}
