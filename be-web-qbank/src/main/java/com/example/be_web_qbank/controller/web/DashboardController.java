package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.dto.qbank.ActivityItem;
import com.example.be_web_qbank.dto.qbank.DashboardSummary;
import com.example.be_web_qbank.service.qbank.DashboardService;
import com.example.be_web_qbank.service.qbank.SubjectScope;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Dashboard: 1 request trả toàn bộ thẻ KPI + biểu đồ trạng thái kiểm định (cache Redis 30s),
 * 1 request trả "Hoạt động gần đây" của chính người đang đăng nhập.
 */
@RestController
@RequestMapping("/web/admin/dashboard")
public class DashboardController {

    private final DashboardService dashboardService;
    private final SubjectScope subjectScope;

    public DashboardController(DashboardService dashboardService, SubjectScope subjectScope) {
        this.dashboardService = dashboardService;
        this.subjectScope = subjectScope;
    }

    @GetMapping("/summary")
    @Transactional(readOnly = true)
    public DashboardSummary summary(@RequestParam(name = "subjectId", required = false) Long subjectId,
                                    Authentication authentication) {
        var access = subjectScope.forActor(WebPrincipal.adminId(authentication));
        if (access.admin()) return dashboardService.summary(subjectId);
        if (subjectId != null) {
            access.requireSubject(subjectId);
            return dashboardService.assignedSummary(List.of(subjectId));
        }
        return dashboardService.assignedSummary(access.subjectIds());
    }

    @GetMapping("/activity")
    @Transactional(readOnly = true)
    public List<ActivityItem> activity(@RequestParam(name = "limit", required = false) Integer limit,
                                       Authentication authentication) {
        Long adminId = WebPrincipal.adminId(authentication);
        var access = subjectScope.forActor(adminId);
        // Historical Redis activity has no subject ID. Do not leak revoked-scope
        // entries to lecturers until the activity format is safely versioned.
        return access.admin() ? dashboardService.activity(adminId, limit) : List.of();
    }
}
