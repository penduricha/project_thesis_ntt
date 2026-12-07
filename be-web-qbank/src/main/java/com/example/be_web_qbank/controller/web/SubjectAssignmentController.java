package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.security.WebPrincipal;
import com.example.be_web_qbank.service.qbank.SubjectAssignmentService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Admin-only management API. No grants are inferred from client-side demo data. */
@RestController
@RequestMapping("/web/admin/subject-assignments")
@PreAuthorize(WebRoles.ADMIN)
public class SubjectAssignmentController {
    private final SubjectAssignmentService assignments;

    public SubjectAssignmentController(SubjectAssignmentService assignments) {
        this.assignments = assignments;
    }

    @GetMapping("/{lecturerId}/subjects")
    public List<Long> list(@PathVariable("lecturerId") Long lecturerId) {
        return assignments.assignedSubjectIds(lecturerId);
    }

    @PutMapping("/{lecturerId}/subjects/{subjectId}")
    public ResponseEntity<Void> assign(@PathVariable("lecturerId") Long lecturerId,
                                       @PathVariable("subjectId") Long subjectId,
                                       Authentication authentication) {
        assignments.assign(lecturerId, subjectId, WebPrincipal.adminId(authentication));
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{lecturerId}/subjects/{subjectId}")
    public ResponseEntity<Void> revoke(@PathVariable("lecturerId") Long lecturerId,
                                       @PathVariable("subjectId") Long subjectId,
                                       Authentication authentication) {
        Long actorId = WebPrincipal.adminId(authentication);
        assignments.revoke(lecturerId, subjectId, actorId);
        return ResponseEntity.noContent().build();
    }
}
