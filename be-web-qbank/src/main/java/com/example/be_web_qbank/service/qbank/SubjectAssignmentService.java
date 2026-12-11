package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.jpa.qbank.SubjectRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Management primitives for explicit lecturer assignments; see SubjectScope for WIP enforcement. */
@Slf4j
@Service
public class SubjectAssignmentService {
    private final JdbcTemplate jdbc;
    private final AdminRepository admins;
    private final SubjectRepository subjects;

    public SubjectAssignmentService(JdbcTemplate jdbc, AdminRepository admins, SubjectRepository subjects) {
        this.jdbc = jdbc;
        this.admins = admins;
        this.subjects = subjects;
    }

    @Transactional(readOnly = true)
    public List<Long> assignedSubjectIds(Long lecturerId) {
        requireId(lecturerId);
        if (!admins.existsById(lecturerId)) throw adminNotFound();
        return jdbc.queryForList(
                "SELECT subject_id FROM ntt_subject_lecturers WHERE admin_id = ? ORDER BY subject_id",
                Long.class, lecturerId);
    }

    /** Idempotent, serialised per target account; the primary key also prevents duplicates. */
    @Transactional
    public void assign(Long lecturerId, Long subjectId, Long actorId) {
        requireId(lecturerId);
        requireId(subjectId);
        requireId(actorId);
        Admin lecturer = lockAccount(lecturerId);
        if (lecturer.getRole() != Role.LECTURER) {
            throw QBankException.badRequest("NOT_LECTURER", "Tài khoản không phải giảng viên.");
        }
        if (!lecturer.isLoginAllowed()) {
            throw QBankException.badRequest("LECTURER_INACTIVE", "Chỉ tài khoản ACTIVE mới được gán môn học.");
        }
        if (!subjects.existsById(subjectId)) {
            throw QBankException.notFound("SUBJECT_NOT_FOUND", "Không tìm thấy môn học.");
        }
        // Preserve the original grant metadata on an idempotent retry.
        jdbc.update("INSERT INTO ntt_subject_lecturers (admin_id, subject_id, assigned_by) "
                        + "VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE subject_id = subject_id",
                lecturerId, subjectId, actorId);
    }

    /** Revocation is allowed even if the target's role subsequently changed. Ghi lại actor_id để audit. */
    @Transactional
    public void revoke(Long lecturerId, Long subjectId, Long actorId) {
        requireId(lecturerId);
        requireId(subjectId);
        requireId(actorId);
        lockAccount(lecturerId);
        int deleted = jdbc.update("DELETE FROM ntt_subject_lecturers WHERE admin_id = ? AND subject_id = ?",
                lecturerId, subjectId);
        if (deleted > 0) {
            log.info("SUBJECT_ASSIGNMENT_REVOKED actorId={} lecturerId={} subjectId={}",
                    actorId, lecturerId, subjectId);
        }
    }

    /** Live lookup; no frontend-provided role or cached assignment is trusted. */
    @Transactional(readOnly = true)
    public boolean isAssigned(Long lecturerId, Long subjectId) {
        if (lecturerId == null || subjectId == null || lecturerId <= 0 || subjectId <= 0) return false;
        Integer count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ntt_subject_lecturers sl JOIN ntt_admins a ON a.admin_id = sl.admin_id "
                        + "WHERE sl.admin_id = ? AND sl.subject_id = ? AND a.role = 'LECTURER' "
                        + "AND a.account_status = 'ACTIVE'",
                Integer.class, lecturerId, subjectId);
        return count != null && count > 0;
    }

    private Admin lockAccount(Long id) {
        Admin result = admins.findForAssignmentUpdate(id);
        if (result == null) throw adminNotFound();
        return result;
    }

    private static void requireId(Long id) {
        if (id == null || id <= 0) throw QBankException.badRequest("INVALID_ID", "Mã định danh không hợp lệ.");
    }

    private static QBankException adminNotFound() {
        return QBankException.notFound("ACCOUNT_NOT_FOUND", "Không tìm thấy tài khoản.");
    }
}
