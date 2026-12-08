package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.controller.web.AiNodeController;
import com.example.be_web_qbank.dto.qbank.AiNodeCheckRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeUpsertRequest;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.exception.qbank.QBankExceptionHandler;
import com.example.be_web_qbank.service.qbank.AiWorkerClient;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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

    @Test void qbankExceptionHandlerFormatsAiNodeErrorsAsJson() throws Exception {
        AiWorkerClient standaloneClient = mock(AiWorkerClient.class);
        when(standaloneClient.listNodes())
                .thenThrow(QBankException.serviceUnavailable("AI_WORKER_NOT_CONFIGURED", "Chưa cấu hình worker."));
        when(standaloneClient.upsertNode(eq("bad-node"), any()))
                .thenThrow(QBankException.badRequest("INVALID_AI_NODE", "Tên node không hợp lệ."));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new AiNodeController(standaloneClient))
                .setControllerAdvice(new QBankExceptionHandler())
                .build();

        mvc.perform(get("/web/admin/ai/nodes"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value("AI_WORKER_NOT_CONFIGURED"))
                .andExpect(jsonPath("$.at").isNotEmpty());

        mvc.perform(put("/web/admin/ai/nodes/bad-node")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"url\":\"https://demo.trycloudflare.com\",\"enabled\":true}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.code").value("INVALID_AI_NODE"));
    }
}
