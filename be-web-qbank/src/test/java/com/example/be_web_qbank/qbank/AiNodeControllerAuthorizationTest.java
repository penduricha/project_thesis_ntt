package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.controller.web.AiNodeController;
import com.example.be_web_qbank.dto.qbank.AiNodeCheckRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeUpsertRequest;
import com.example.be_web_qbank.service.qbank.AiWorkerClient;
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
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@SpringJUnitConfig(AiNodeControllerAuthorizationTest.Config.class)
class AiNodeControllerAuthorizationTest {
    @Configuration
    @EnableMethodSecurity
    static class Config {
        @Bean AiWorkerClient workerClient() { return mock(AiWorkerClient.class); }
        @Bean AiNodeController controller(AiWorkerClient workerClient) {
            return new AiNodeController(workerClient);
        }
    }

    @Autowired AiNodeController controller;
    @Autowired AiWorkerClient workerClient;

    @AfterEach void clear() {
        SecurityContextHolder.clearContext();
        reset(workerClient);
    }

    private void authenticate(long id, String role) {
        var auth = UsernamePasswordAuthenticationToken.authenticated(
                id, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    @Test void lecturerCannotManageAiNodes() {
        authenticate(7, "LECTURER");
        var upsert = new AiNodeUpsertRequest("https://demo.trycloudflare.com", "secret-token-value-1234", true, 3);
        var check = new AiNodeCheckRequest("https://demo.trycloudflare.com", "secret-token-value-1234");
        assertThrows(AccessDeniedException.class, () -> controller.list());
        assertThrows(AccessDeniedException.class, () -> controller.upsert("colab-1", upsert));
        assertThrows(AccessDeniedException.class, () -> controller.remove("colab-1"));
        assertThrows(AccessDeniedException.class, () -> controller.check(check));
        verifyNoInteractions(workerClient);
    }

    @Test void administratorCanManageAiNodes() {
        authenticate(1, "ADMIN");
        var upsert = new AiNodeUpsertRequest("https://demo.trycloudflare.com", "secret-token-value-1234", true, 3);
        var check = new AiNodeCheckRequest("https://demo.trycloudflare.com", "secret-token-value-1234");
        controller.list();
        controller.upsert("colab-1", upsert);
        controller.remove("colab-1");
        controller.check(check);
        verify(workerClient).listNodes();
        verify(workerClient).upsertNode("colab-1", upsert);
        verify(workerClient).removeNode("colab-1");
        verify(workerClient).checkNode(check);
    }
}
