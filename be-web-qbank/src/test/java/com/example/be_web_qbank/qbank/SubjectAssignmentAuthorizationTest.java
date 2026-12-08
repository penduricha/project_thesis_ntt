package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.controller.web.SubjectAssignmentController;
import com.example.be_web_qbank.service.qbank.SubjectAssignmentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

@SpringJUnitConfig(SubjectAssignmentAuthorizationTest.Config.class)
class SubjectAssignmentAuthorizationTest {
    @Configuration
    @EnableMethodSecurity
    static class Config {
        @Bean SubjectAssignmentService assignments() { return mock(SubjectAssignmentService.class); }
        @Bean SubjectAssignmentController controller(SubjectAssignmentService service) {
            return new SubjectAssignmentController(service);
        }
    }

    @Autowired SubjectAssignmentController controller;
    @Autowired SubjectAssignmentService service;

    @AfterEach void clear() {
        SecurityContextHolder.clearContext();
        reset(service);
    }

    private UsernamePasswordAuthenticationToken authenticate(long id, String role) {
        var auth = UsernamePasswordAuthenticationToken.authenticated(
                id, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        SecurityContextHolder.getContext().setAuthentication(auth);
        return auth;
    }

    @Test void lecturerCannotManageAssignments() {
        var auth = authenticate(7, "LECTURER");
        assertThrows(AccessDeniedException.class, () -> controller.list(7L));
        assertThrows(AccessDeniedException.class, () -> controller.assign(7L, 8L, auth));
        assertThrows(AccessDeniedException.class, () -> controller.revoke(7L, 8L, auth));
        verifyNoInteractions(service);
    }

    @Test void administratorCanManageAndActorComesFromPrincipal() {
        var auth = authenticate(1, "ADMIN");
        controller.list(7L);
        controller.assign(7L, 8L, auth);
        controller.revoke(7L, 8L, auth);
        verify(service).assignedSubjectIds(7L);
        verify(service).assign(7L, 8L, 1L);
        verify(service).revoke(7L, 8L, 1L);
    }
}
