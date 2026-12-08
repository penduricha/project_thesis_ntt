package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.security.password.MgmtPassword;
import com.example.be_web_qbank.service.jpa.impl.AdminServiceImpl;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Endpoint hỗ trợ tạo/liệt kê nhanh tài khoản trong môi trường phát triển ({@code dev/local/test}).
 * Không kích hoạt ở production và luôn yêu cầu {@code ROLE_ADMIN}. Không trả về PII nhạy cảm
 * (CCCD, địa chỉ, ngày sinh, hash mật khẩu).
 */
@Profile({"dev", "local", "test"})
@RestController
@RequestMapping("/web/admin")
@PreAuthorize(WebRoles.ADMIN)
public class AdminControllerTest {

    private final AdminServiceImpl adminServiceImpl;

    public AdminControllerTest(AdminServiceImpl adminServiceImpl) {
        this.adminServiceImpl = adminServiceImpl;
    }

    public record AdminSummary(Long adminId, String adminName, Role role, AccountStatus accountStatus, Boolean totpEnabled) {
        static AdminSummary from(Admin admin) {
            return new AdminSummary(
                    admin.getAdminId(),
                    admin.getAdminName(),
                    admin.getRole(),
                    admin.getAccountStatus(),
                    admin.getTotpEnabled());
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> postAdmin(@RequestBody Map<String, Object> adminToPost) {
        Long adminId = toLong(adminToPost.get("adminId"));
        String adminName = toNonBlank(adminToPost.get("adminName"));
        String password = toNonBlank(adminToPost.get("password"));
        Boolean gender = adminToPost.get("gender") instanceof Boolean b ? b : null;
        String address = toNonBlank(adminToPost.get("address"));
        String idCard = toNonBlank(adminToPost.get("idCard"));
        Long courseId = toLong(adminToPost.get("courseId"));

        Integer day = toInt(adminToPost.get("dateOfBirthAdminDay"));
        Integer month = toInt(adminToPost.get("dateOfBirthAdminMonth"));
        Integer year = toInt(adminToPost.get("dateOfBirthAdminYear"));

        if (adminId == null || adminName == null || password == null || day == null || month == null || year == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Thiếu thông tin bắt buộc (adminId, adminName, password, ngày/tháng/năm sinh)."));
        }

        final LocalDate dateOfBirth;
        try {
            dateOfBirth = LocalDate.of(year, month, day);
        } catch (DateTimeException ex) {
            return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Ngày tháng năm sinh không hợp lệ."));
        }

        MgmtPassword mgmtPassword = new MgmtPassword();
        Admin admin = new Admin();
        admin.setAdminId(adminId);
        admin.setPassword(mgmtPassword.generateHash(password, 12));
        admin.setAdminName(adminName);
        admin.setGender(gender);
        admin.setDateOfBirthAdmin(dateOfBirth);
        admin.setAddress(address);
        admin.setIdCard(idCard);

        if (adminServiceImpl.addAdmin(admin, courseId)) {
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("success", true);
            response.put("status", HttpStatus.CREATED.value());
            response.put("message", "Added account successfully");
            response.put("data", AdminSummary.from(admin));
            return ResponseEntity.status(HttpStatus.CREATED).body(response);
        }
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of(
                "success", false,
                "message", "Không thể tạo tài khoản."));
    }

    @GetMapping("/all")
    public ResponseEntity<List<AdminSummary>> getAllAdmins() {
        List<AdminSummary> summaries = adminServiceImpl.getAllAdmins().stream()
                .map(AdminSummary::from)
                .toList();
        return ResponseEntity.ok(summaries);
    }

    private static Long toLong(Object raw) {
        return raw instanceof Number n ? n.longValue() : null;
    }

    private static Integer toInt(Object raw) {
        return raw instanceof Number n ? n.intValue() : null;
    }

    private static String toNonBlank(Object raw) {
        if (raw instanceof String s) {
            String trimmed = s.trim();
            return trimmed.isEmpty() ? null : trimmed;
        }
        return null;
    }
}
