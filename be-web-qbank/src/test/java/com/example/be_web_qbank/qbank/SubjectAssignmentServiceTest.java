package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_qbank.service.qbank.SubjectAssignmentService;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class SubjectAssignmentServiceTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AdminRepository admins = mock(AdminRepository.class);
    private final SubjectRepository subjects = mock(SubjectRepository.class);
    private final SubjectAssignmentService service = new SubjectAssignmentService(jdbc, admins, subjects);

    @Test
    void grantUsesLockedLecturerAndAuthenticatedActor() {
        Admin lecturer = new Admin();
        lecturer.setRole(Role.LECTURER);
        lecturer.setAccountStatus(AccountStatus.ACTIVE);
        when(admins.findForAssignmentUpdate(7L)).thenReturn(lecturer);
        when(subjects.existsById(8L)).thenReturn(true);
        service.assign(7L, 8L, 1L);
        verify(admins).findForAssignmentUpdate(7L);
        verify(jdbc).update(contains("ON DUPLICATE KEY"), eq(7L), eq(8L), eq(1L));
    }

    @Test
    void pendingOrLegacyStatusCannotReceiveSubjectAssignments() {
        Admin account = new Admin();
        account.setRole(Role.LECTURER);
        when(admins.findForAssignmentUpdate(7L)).thenReturn(account);
        assertEquals("LECTURER_INACTIVE", assertThrows(QBankException.class,
                () -> service.assign(7L, 8L, 1L)).getCode());
        account.setAccountStatus(null);
        assertEquals("LECTURER_INACTIVE", assertThrows(QBankException.class,
                () -> service.assign(7L, 8L, 1L)).getCode());
        verifyNoInteractions(jdbc);
    }

    @Test
    void rejectInvalidSubjectsAndNonLecturersBeforeWriting() {
        Admin account = new Admin();
        account.setRole(Role.ADMIN);
        when(admins.findForAssignmentUpdate(7L)).thenReturn(account);
        assertEquals("NOT_LECTURER", assertThrows(QBankException.class, () -> service.assign(7L, 8L, 1L)).getCode());
        account.setRole(Role.LECTURER);
        account.setAccountStatus(AccountStatus.ACTIVE);
        assertEquals("SUBJECT_NOT_FOUND", assertThrows(QBankException.class, () -> service.assign(7L, 8L, 1L)).getCode());
        assertEquals("INVALID_ID", assertThrows(QBankException.class, () -> service.assign(0L, 8L, 1L)).getCode());
        verifyNoInteractions(jdbc);
    }

    @Test
    void revokeAlsoWorksAfterRoleChangeAndListsOnlyTarget() {
        Admin account = new Admin();
        account.setRole(Role.ADMIN);
        when(admins.findForAssignmentUpdate(7L)).thenReturn(account);
        when(admins.existsById(7L)).thenReturn(true);
        when(jdbc.queryForList(anyString(), eq(Long.class), eq(7L))).thenReturn(List.of(8L, 9L));
        assertEquals(List.of(8L, 9L), service.assignedSubjectIds(7L));
        service.revoke(7L, 8L, 1L);
        verify(jdbc).update(contains("DELETE FROM ntt_subject_lecturers"), eq(7L), eq(8L));
    }

    @Test
    void accessIsFailClosedAndDatabaseErrorsPropagate() {
        assertFalse(service.isAssigned(null, 8L));
        assertFalse(service.isAssigned(7L, -1L));
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(7L), eq(8L))).thenReturn(0, 1);
        assertFalse(service.isAssigned(7L, 8L));
        assertTrue(service.isAssigned(7L, 8L));
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(7L), eq(9L)))
                .thenThrow(new IllegalStateException("DB unavailable"));
        assertThrows(IllegalStateException.class, () -> service.isAssigned(7L, 9L));
    }
}
