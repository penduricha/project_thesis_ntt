package com.example.be_web_qbank.security;

import com.example.be_web_qbank.BeWebQBankApplication;
import com.example.be_web_qbank.chat.security.ChatJwtFilter;
import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.example.be_web_qbank.model.jpa.Admin;
import com.example.be_web_qbank.repository.jpa.AdminRepository;
import com.example.be_web_qbank.security.jwt.JwtAuthenticationFilter;
import com.example.be_web_qbank.security.jwt.user.AdminJwtTokenProvider;
import com.example.be_web_qbank.service.redis.AdminTokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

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
    void webBearerFilterStillAuthenticatesAnAllowedAccount() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setRole(Role.LECTURER);
        admin.setAccountStatus(AccountStatus.ACTIVE);
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");
        new JwtAuthenticationFilter(provider, tokens, admins).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(7L, SecurityContextHolder.getContext().getAuthentication().getPrincipal());
        assertEquals("ROLE_LECTURER", SecurityContextHolder.getContext().getAuthentication().getAuthorities().iterator().next().getAuthority());
    }

    @Test
    void webBearerFilterRejectsDisabledAccount() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        Admin admin = new Admin();
        admin.setRole(Role.ADMIN);
        admin.setAccountStatus(AccountStatus.DISABLED);
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);
        when(admins.findAdminByAdminId(7L)).thenReturn(admin);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");
        new JwtAuthenticationFilter(provider, tokens, admins).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    @Test
    void mobileTokenCannotAuthenticateWebEndpoint() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        when(provider.parseIdentity("mobile", "ACCESS")).thenReturn(new AuthSessionStore.Identity(
                7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007"));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer mobile");
        new JwtAuthenticationFilter(provider, tokens, admins).doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verifyNoInteractions(tokens);
    }

    @Test
    void authenticationStoreFailureReturns503AndDoesNotInvokeProtectedHandler() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        var webIdentity = new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007");
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(webIdentity);
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenThrow(new IllegalStateException("offline"));
        MockHttpServletRequest web = new MockHttpServletRequest(); web.setServletPath("/web/admin/questions");
        web.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new JwtAuthenticationFilter(provider, tokens, admins).doFilter(web, response, chain);
        assertEquals(503, response.getStatus());
        assertNull(chain.getRequest());
        assertNull(SecurityContextHolder.getContext().getAuthentication());

        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007"));
        MockHttpServletRequest chat = new MockHttpServletRequest(); chat.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse chatResponse = new MockHttpServletResponse();
        MockFilterChain chatChain = new MockFilterChain();
        new ChatJwtFilter(provider, tokens, admins).doFilter(chat, chatResponse, chatChain);
        assertEquals(503, chatResponse.getStatus());
        assertNull(chatChain.getRequest());
    }

    @Test
    void roleDatabaseFailureIsNotReportedAsExpiredCredentials() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.WEB, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);
        when(admins.findAdminByAdminId(7L)).thenThrow(new IllegalStateException("database offline"));
        MockHttpServletRequest request = new MockHttpServletRequest(); request.setServletPath("/web/admin/questions");
        request.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse response = new MockHttpServletResponse();
        new JwtAuthenticationFilter(provider, tokens, admins).doFilter(request, response, new MockFilterChain());
        assertEquals(503, response.getStatus());
    }

    @Test
    void chatBearerFilterStillAuthenticatesButBasicCredentialsDoNot() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        Admin active = new Admin();
        active.setAccountStatus(AccountStatus.ACTIVE);
        ChatJwtFilter filter = new ChatJwtFilter(provider, tokens, admins);
        MockHttpServletRequest basic = new MockHttpServletRequest();
        basic.addHeader("Authorization", "Basic dXNlcjpwYXNz");
        filter.doFilter(basic, new MockHttpServletResponse(), new MockFilterChain());
        assertNull(SecurityContextHolder.getContext().getAuthentication());

        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);
        when(admins.findAdminByAdminId(7L)).thenReturn(active);
        MockHttpServletRequest bearer = new MockHttpServletRequest();
        bearer.addHeader("Authorization", "Bearer valid");
        filter.doFilter(bearer, new MockHttpServletResponse(), new MockFilterChain());
        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(7L, SecurityContextHolder.getContext().getAuthentication().getPrincipal());
    }

    @Test
    void chatBearerFilterRejectsLockedDisabledAndMissingAccounts() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);

        ChatJwtFilter filter = new ChatJwtFilter(provider, tokens, admins);
        for (AccountStatus blocked : new AccountStatus[]{AccountStatus.PENDING, AccountStatus.LOCKED, AccountStatus.DISABLED}) {
            SecurityContextHolder.clearContext();
            Admin admin = new Admin();
            admin.setAccountStatus(blocked);
            when(admins.findAdminByAdminId(7L)).thenReturn(admin);
            MockHttpServletRequest req = new MockHttpServletRequest();
            req.addHeader("Authorization", "Bearer valid");
            filter.doFilter(req, new MockHttpServletResponse(), new MockFilterChain());
            assertNull(SecurityContextHolder.getContext().getAuthentication(), "Should block " + blocked);
        }

        SecurityContextHolder.clearContext();
        when(admins.findAdminByAdminId(7L)).thenReturn(null);
        MockHttpServletRequest missing = new MockHttpServletRequest();
        missing.addHeader("Authorization", "Bearer valid");
        filter.doFilter(missing, new MockHttpServletResponse(), new MockFilterChain());
        assertNull(SecurityContextHolder.getContext().getAuthentication());
    }

    @Test
    void chatBearerFilterReturns503WhenAccountDatabaseFails() throws Exception {
        AdminJwtTokenProvider provider = mock(AdminJwtTokenProvider.class);
        AdminTokenService tokens = mock(AdminTokenService.class);
        AdminRepository admins = mock(AdminRepository.class);
        when(provider.parseIdentity("valid", "ACCESS")).thenReturn(new AuthSessionStore.Identity(7L, AuthSessionStore.Client.MOBILE, "00000000-0000-0000-0000-000000000007"));
        when(tokens.findAdminAccessTokenByJwtToken("valid")).thenReturn(true);
        when(admins.findAdminByAdminId(7L)).thenThrow(new IllegalStateException("database offline"));
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("Authorization", "Bearer valid");
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        new ChatJwtFilter(provider, tokens, admins).doFilter(req, res, chain);
        assertEquals(503, res.getStatus());
        assertNull(chain.getRequest());
    }
}
