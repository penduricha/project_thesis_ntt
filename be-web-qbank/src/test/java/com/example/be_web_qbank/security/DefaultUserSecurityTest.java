package com.example.be_web_qbank.security;

import com.example.be_web_qbank.BeWebQBankApplication;
import com.example.be_web_qbank.chat.security.ChatJwtFilter;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.security.jwt.JwtAuthenticationFilter;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DefaultUserSecurityTest {
    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void onlyTheUnusedDefaultUserIsExcludedAndDataRestIsAbsent() {
        SpringBootApplication configuration = BeWebQBankApplication.class.getAnnotation(SpringBootApplication.class);
        assertNotNull(configuration);
        assertArrayEquals(new Class<?>[]{UserDetailsServiceAutoConfiguration.class}, configuration.exclude());
        // RepositoryRestMvcAutoConfiguration nằm trong spring-boot-autoconfigure nên luôn có mặt;
        // kiểm tra trực tiếp class của spring-data-rest-core / spring-data-rest-webmvc & spring-rabbit.
        assertThrows(ClassNotFoundException.class, () -> Class.forName(
                "org.springframework.data.rest.webmvc.config.RepositoryRestMvcConfiguration"));
        assertThrows(ClassNotFoundException.class, () -> Class.forName(
                "org.springframework.data.rest.core.annotation.RepositoryRestResource"));
        assertThrows(ClassNotFoundException.class, () -> Class.forName(
                "org.springframework.amqp.rabbit.core.RabbitTemplate"));
    }

    @Test
    void webBearerFilterUsesTheValidatedCurrentRoleAndPreservesSessionDetails() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        AuthSessionStore.Identity identity = identity(AuthSessionStore.Client.WEB);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.WEB))
                .thenReturn(Optional.of(new AdminTokenService.AuthenticatedAdmin(identity, Role.LECTURER)));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");

        new JwtAuthenticationFilter(tokens).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        var authentication = SecurityContextHolder.getContext().getAuthentication();
        assertNotNull(authentication);
        assertEquals(7L, authentication.getPrincipal());
        assertEquals("ROLE_LECTURER", authentication.getAuthorities().iterator().next().getAuthority());
        assertEquals(identity, authentication.getDetails());
    }

    @Test
    void webBearerFilterRejectsAnAccountNotAllowedByCurrentAccountValidation() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.WEB)).thenReturn(Optional.empty());
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");

        new JwtAuthenticationFilter(tokens).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    @Test
    void mobileTokenCannotAuthenticateWebEndpoint() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("mobile", AuthSessionStore.Client.WEB)).thenReturn(Optional.empty());
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer mobile");

        new JwtAuthenticationFilter(tokens).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(tokens).authenticateAccessToken("mobile", AuthSessionStore.Client.WEB);
    }

    @Test
    void authenticationStoreFailureReturns503AndDoesNotInvokeProtectedHandler() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.WEB))
                .thenThrow(new IllegalStateException("offline"));
        MockHttpServletRequest web = new MockHttpServletRequest(); web.setServletPath("/web/admin/questions");
        web.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new JwtAuthenticationFilter(tokens).doFilter(web, response, chain);
        assertEquals(503, response.getStatus());
        assertNull(chain.getRequest());
        assertNull(SecurityContextHolder.getContext().getAuthentication());

        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.MOBILE))
                .thenThrow(new IllegalStateException("offline"));
        MockHttpServletRequest chat = new MockHttpServletRequest(); chat.setServletPath("/mobile/chat/messages");
        chat.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse chatResponse = new MockHttpServletResponse();
        MockFilterChain chatChain = new MockFilterChain();
        new ChatJwtFilter(tokens).doFilter(chat, chatResponse, chatChain);
        assertEquals(503, chatResponse.getStatus());
        assertNull(chatChain.getRequest());
    }

    @Test
    void roleDatabaseFailureIsNotReportedAsExpiredCredentials() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.WEB))
                .thenThrow(new IllegalStateException("database offline"));
        MockHttpServletRequest request = new MockHttpServletRequest(); request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse response = new MockHttpServletResponse();

        new JwtAuthenticationFilter(tokens).doFilter(request, response, new MockFilterChain());

        assertEquals(503, response.getStatus());
    }

    @Test
    void chatBearerFilterStillAuthenticatesButBasicCredentialsDoNot() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        ChatJwtFilter filter = new ChatJwtFilter(tokens);
        MockHttpServletRequest basic = new MockHttpServletRequest();
        basic.addHeader("Authorization", "Basic dXNlcjpwYXNz");
        filter.doFilter(basic, new MockHttpServletResponse(), new MockFilterChain());
        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verifyNoInteractions(tokens);

        AuthSessionStore.Identity identity = identity(AuthSessionStore.Client.MOBILE);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.MOBILE))
                .thenReturn(Optional.of(new AdminTokenService.AuthenticatedAdmin(identity, null)));
        MockHttpServletRequest bearer = new MockHttpServletRequest();
        bearer.addHeader("Authorization", "Bearer valid");
        filter.doFilter(bearer, new MockHttpServletResponse(), new MockFilterChain());
        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(7L, SecurityContextHolder.getContext().getAuthentication().getPrincipal());
        assertEquals(identity, SecurityContextHolder.getContext().getAuthentication().getDetails());
    }

    @Test
    void chatBearerFilterDoesNotAuthenticateWithoutAValidatedActiveAccount() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.MOBILE)).thenReturn(Optional.empty());
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer valid");

        new ChatJwtFilter(tokens).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());

        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    @Test
    void chatBearerFilterReturns503WhenAccountDatabaseFails() throws Exception {
        AdminTokenService tokens = mock(AdminTokenService.class);
        when(tokens.authenticateAccessToken("valid", AuthSessionStore.Client.MOBILE))
                .thenThrow(new IllegalStateException("database offline"));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();

        new ChatJwtFilter(tokens).doFilter(request, response, chain);

        assertEquals(503, response.getStatus());
        assertNull(chain.getRequest());
    }

    private static AuthSessionStore.Identity identity(AuthSessionStore.Client client) {
        return new AuthSessionStore.Identity(7L, client, "00000000-0000-0000-0000-000000000007");
    }
}
