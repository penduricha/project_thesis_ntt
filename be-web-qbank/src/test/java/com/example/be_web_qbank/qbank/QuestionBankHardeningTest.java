package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.controller.mobile.AdminControllerMgmtMobile;
import com.example.be_web_qbank.controller.web.AdminControllerMgmtWeb;
import com.example.be_web_qbank.controller.web.AiJobController;
import com.example.be_web_qbank.controller.web.AiNodeController;
import com.example.be_web_qbank.controller.web.CatalogController;
import com.example.be_web_qbank.controller.web.DashboardController;
import com.example.be_web_qbank.controller.web.QuestionBankController;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.exception.qbank.QBankExceptionHandler;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.model.redis.AdminAccessToken;
import com.example.be_web_qbank.model.redis.AdminRefreshToken;
import com.example.be_web_qbank.repository.redis.UiAiJobViewRepository;
import com.example.be_web_qbank.service.qbank.AiWorkerClient;
import com.example.be_web_qbank.service.qbank.UiStateStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.RedisHash;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.RestClient;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

class QuestionBankHardeningTest {

    @AfterEach
    void cleanupTransactionSync() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.clearSynchronization();
        }
        TransactionSynchronizationManager.setActualTransactionActive(false);
    }

    @Test
    void newAdminDefaultsToLeastPrivilegeLecturer() {
        assertEquals(Role.LECTURER, new Admin().getRole());
    }

    @Test
    void redisTokenModelsMatchJwtTtlAndRedactRawJwtInToString() {
        RedisHash accessHash = AdminAccessToken.class.getAnnotation(RedisHash.class);
        RedisHash refreshHash = AdminRefreshToken.class.getAnnotation(RedisHash.class);
        assertNotNull(accessHash);
        assertNotNull(refreshHash);
        assertEquals(300L, accessHash.timeToLive());
        assertEquals(604_800L, refreshHash.timeToLive()); // 7 days == AdminJwtTokenProvider.REFRESH_TOKEN_EXPIRATION

        String secretJwt = "eyJhbGciOiJIUzI1NiJ9.supersecret.signature";
        AdminAccessToken access = new AdminAccessToken(1L, 7L, secretJwt, null);
        AdminRefreshToken refresh = new AdminRefreshToken(2L, 7L, secretJwt, null);
        assertFalse(access.toString().contains(secretJwt));
        assertFalse(refresh.toString().contains(secretJwt));
    }

    @Test
    void qbankExceptionHandlerCoversAiNodeController() {
        RestControllerAdvice advice = QBankExceptionHandler.class.getAnnotation(RestControllerAdvice.class);
        assertNotNull(advice);
        assertTrue(Arrays.asList(advice.assignableTypes()).contains(AiNodeController.class));
    }

    @Test
    void aiCheckDoesNotHoldOuterTransactionalAndReadEndpointsAreReadOnly() throws Exception {
        Method aiCheck = QuestionBankController.class.getMethod("aiCheck", Long.class, Authentication.class);
        assertNull(aiCheck.getAnnotation(Transactional.class),
                "aiCheck calls HTTP up to 20s and must not hold a HikariCP transaction");

        assertReadOnly(QuestionBankController.class.getMethod("list",
                Long.class, Long.class, String.class, String.class, String.class,
                int.class, int.class, boolean.class, Authentication.class));
        assertReadOnly(QuestionBankController.class.getMethod("get", Long.class, Authentication.class));
        assertReadOnly(QuestionBankController.class.getMethod("revisions", Long.class, Authentication.class));
        assertReadOnly(QuestionBankController.class.getMethod("suggestions", Long.class, Authentication.class));

        assertReadOnly(AiJobController.class.getMethod("job", String.class, Authentication.class));
        assertReadOnly(AiJobController.class.getMethod("suggestions", String.class, Authentication.class));

        assertReadOnly(DashboardController.class.getMethod("summary", Long.class, Authentication.class));
        assertReadOnly(DashboardController.class.getMethod("activity", Integer.class, Authentication.class));

        assertReadOnly(CatalogController.class.getMethod("subjects", boolean.class, Authentication.class));
        assertReadOnly(CatalogController.class.getMethod("subject", Long.class, Authentication.class));
        assertReadOnly(CatalogController.class.getMethod("topics", Long.class, Authentication.class));
        assertReadOnly(CatalogController.class.getMethod("issueTypes"));
    }

    @Test
    void evictDashboardAfterCommitWaitsUntilCommit() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        UiStateStore store = new UiStateStore(redis, new ObjectMapper(), mock(UiAiJobViewRepository.class));

        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setActualTransactionActive(true);

        store.evictDashboardAfterCommit(42L);
        verify(redis, never()).delete(anyCollection());

        for (TransactionSynchronization sync : TransactionSynchronizationManager.getSynchronizations()) {
            sync.afterCommit();
        }
        verify(redis, times(1)).delete(argThat((Collection<String> keys) ->
                keys.containsAll(List.of("ui:dashboard:all", "ui:dashboard:subject:42"))));
    }

    @Test
    void aiWorkerClientAllowsBlankTokenWhenDisabledButFailsFastWhenEnabled() {
        AiWorkerClient disabled = new AiWorkerClient(RestClient.builder(), new ObjectMapper(), "", "", 3000, 20000);
        assertFalse(disabled.isConfigured());

        assertThrows(IllegalStateException.class, () -> new AiWorkerClient(
                RestClient.builder(), new ObjectMapper(), "http://ai_worker:8082/api", "", 3000, 20000));
    }

    @Test
    void autoLoginAndRefreshAcceptPostAlongsideLegacyGet() throws Exception {
        assertSupportsPostAndGet(AdminControllerMgmtWeb.class.getMethod("loginAdminAutoBySendAccessToken", String.class));
        assertSupportsPostAndGet(AdminControllerMgmtWeb.class.getMethod("loginAdminAutoBySendRefreshToken", String.class));
        assertSupportsPostAndGet(AdminControllerMgmtMobile.class.getMethod("loginAdminMobileAutoBySendAccessToken", String.class));
        assertSupportsPostAndGet(AdminControllerMgmtMobile.class.getMethod("loginAdminMobileAutoBySendRefreshToken", String.class));
    }

    private static void assertReadOnly(Method method) {
        Transactional tx = method.getAnnotation(Transactional.class);
        assertNotNull(tx, method.getName() + " should declare @Transactional(readOnly = true)");
        assertTrue(tx.readOnly(), method.getName() + " should be readOnly = true");
    }

    private static void assertSupportsPostAndGet(Method method) {
        RequestMapping mapping = method.getAnnotation(RequestMapping.class);
        assertNotNull(mapping, method.getName() + " should use @RequestMapping");
        List<RequestMethod> methods = Arrays.asList(mapping.method());
        assertTrue(methods.contains(RequestMethod.POST), method.getName() + " must accept POST");
        assertTrue(methods.contains(RequestMethod.GET), method.getName() + " must keep legacy GET");
    }
}
