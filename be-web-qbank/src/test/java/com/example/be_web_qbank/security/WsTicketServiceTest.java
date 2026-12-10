package com.example.be_web_qbank.security;

import com.example.be_web_qbank.chat.ChatProperties;
import com.example.be_web_qbank.chat.dto.WsTicketDto;
import com.example.be_web_qbank.chat.exception.ChatException;
import com.example.be_web_qbank.chat.service.ChatRateLimiter;
import com.example.be_web_qbank.chat.service.WsTicketService;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class WsTicketServiceTest {
    private static final AuthSessionStore.Identity IDENTITY = new AuthSessionStore.Identity(
            7L, AuthSessionStore.Client.MOBILE, "00000000-0000-4000-8000-000000000007");

    @Test
    void ticketLifetimeAndPayloadAreBoundToAccessExpiry() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked")
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        ChatProperties properties = new ChatProperties();
        properties.getWs().setTicketTtlSeconds(300);
        ChatRateLimiter rateLimiter = mock(ChatRateLimiter.class);
        WsTicketService service = new WsTicketService(redis, properties, rateLimiter);
        Instant accessExpiry = Instant.now().plusMillis(500);

        WsTicketDto issued = service.issue(IDENTITY, accessExpiry);

        assertEquals(1, issued.expiresInSec());
        var valueCaptor = org.mockito.ArgumentCaptor.forClass(String.class);
        var ttlCaptor = org.mockito.ArgumentCaptor.forClass(Duration.class);
        verify(values).set(eq("chat:ws-ticket:" + issued.ticket()), valueCaptor.capture(), ttlCaptor.capture());
        assertEquals(Duration.ofSeconds(1), ttlCaptor.getValue());
        assertEquals("7|MOBILE|" + IDENTITY.sessionId() + "|" + accessExpiry.toEpochMilli(), valueCaptor.getValue());
        verify(rateLimiter).check("ticket", 7L, properties.getRate().getTicketsPerMinute(), 60);
    }

    @Test
    void refusesToIssueTicketForExpiredAccessToken() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ChatRateLimiter rateLimiter = mock(ChatRateLimiter.class);
        WsTicketService service = new WsTicketService(redis, new ChatProperties(), rateLimiter);

        assertThrows(ChatException.class, () -> service.issue(IDENTITY, Instant.now().minusMillis(1)));

        verifyNoInteractions(redis, rateLimiter);
    }
}
