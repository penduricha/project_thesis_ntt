package com.example.be_web_admin.qbank;

import com.example.be_web_admin.controller.web.QuestionBankController;
import com.example.be_web_admin.exception.qbank.QBankException;
import com.example.be_web_admin.exception.qbank.QBankExceptionHandler;
import com.example.be_web_admin.service.qbank.*;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class PrioritySafetyControllerTest {
    private SubjectScope adminScope() {
        SubjectScope scope = mock(SubjectScope.class);
        when(scope.forActor(anyLong())).thenReturn(new SubjectScope.Access(true, List.of()));
        return scope;
    }
    @Test
    void draftFailureReturns503RatherThanSuccessOrNoContent() throws Exception {
        UiStateStore state = mock(UiStateStore.class);
        QuestionBankController controller = new QuestionBankController(mock(QuestionService.class),
                mock(QuestionImportService.class), mock(AiCheckService.class), state, adminScope());
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(new QBankExceptionHandler()).build();
        var principal = UsernamePasswordAuthenticationToken.authenticated(13L, "", List.of());
        doThrow(QBankException.serviceUnavailable("DRAFT_UNAVAILABLE", "unavailable"))
                .when(state).saveDraft(eq(13L), anyString(), any());
        when(state.readDraft(eq(13L), anyString()))
                .thenThrow(QBankException.serviceUnavailable("DRAFT_UNAVAILABLE", "unavailable"));
        mvc.perform(put("/web/admin/questions/draft").principal(principal)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"stem\":\"question\"}"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("DRAFT_UNAVAILABLE"));
        mvc.perform(get("/web/admin/questions/draft").principal(principal))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("DRAFT_UNAVAILABLE"));
    }

    @Test
    void suggestionRequestUsesAuthenticatedIdentity() throws Exception {
        QuestionService questions = mock(QuestionService.class);
        QuestionBankController controller = new QuestionBankController(questions,
                mock(QuestionImportService.class), mock(AiCheckService.class), mock(UiStateStore.class), adminScope());
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(new QBankExceptionHandler()).build();
        when(questions.latestSuggestions(10L, 13L)).thenReturn(List.of());
        mvc.perform(get("/web/admin/questions/10/ai-suggestions")
                        .principal(UsernamePasswordAuthenticationToken.authenticated(13L, "", List.of())))
                .andExpect(status().isOk());
        verify(questions).latestSuggestions(10L, 13L);
    }
}
