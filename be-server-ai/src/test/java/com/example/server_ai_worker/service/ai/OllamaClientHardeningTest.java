package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;

import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.enums.AiErrorCode;
import com.example.server_ai_worker.repository.jpa.AiTaskRepository;
import com.example.server_ai_worker.service.redis.AiCacheService;
import com.example.server_ai_worker.service.redis.AiQueueService;
import com.fasterxml.jackson.databind.ObjectMapper;

class OllamaClientHardeningTest {

    @Test
    void readBoundedUtf8AllowsExactLimitAndRejectsOversizedPayload() throws Exception {
        byte[] exact = "abcdefgh".getBytes(StandardCharsets.UTF_8);
        assertEquals("abcdefgh", OllamaClient.readBoundedUtf8(new ByteArrayInputStream(exact), 8));

        byte[] tooLarge = "abcdefghi".getBytes(StandardCharsets.UTF_8);
        LlmException ex = assertThrows(LlmException.class,
                () -> OllamaClient.readBoundedUtf8(new ByteArrayInputStream(tooLarge), 8));
        assertEquals(AiErrorCode.LLM_BAD_JSON, ex.getCode());
    }

    @Test
    void metaCacheEvictsOldTunnelUrlsAtLruCap() {
        OllamaClient client = new OllamaClient(new AiProperties(), new ObjectMapper());
        for (int i = 0; i < 100; i++) {
            client.putMetaForTest("https://ephemeral-" + i + ".trycloudflare.com", "digest" + i, "ollama/0.5");
        }
        assertEquals(OllamaClient.META_CACHE_MAX_ENTRIES, client.metaCacheSize());
    }

    @Test
    void rejectsPrivateLoopbackLinkLocalCgnatAndUlaAddresses() throws Exception {
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("127.0.0.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("10.0.0.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("172.16.0.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("192.168.1.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("169.254.169.254")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("100.64.0.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("0.0.0.0")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("0.1.2.3")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("192.0.2.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("198.18.0.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("203.0.113.1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("255.255.255.255")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("::1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("fd00::1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("2001:db8::1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("2002::1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("3fff::1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("64:ff9b::a00:1")));
        assertTrue(OllamaClient.isDisallowedAddress(InetAddress.getByName("::ffff:127.0.0.1")));
        assertFalse(OllamaClient.isDisallowedAddress(InetAddress.getByName("1.1.1.1")));
        assertFalse(OllamaClient.isDisallowedAddress(InetAddress.getByName("2606:4700:4700::1111")));

        AiProperties props = new AiProperties();
        props.getLlm().setAllowedHostSuffixes(List.of(".trycloudflare.com"));
        OllamaClient outsideAllowlist = new OllamaClient(props, new ObjectMapper(), host -> {
            throw new AssertionError("DNS must not run for a hostname outside the configured suffix");
        });
        assertThrows(LlmException.class, () -> outsideAllowlist.resolvePinnedAddresses(
                URI.create("https://eviltrycloudflare.com/health")));

        OllamaClient privateDns = new OllamaClient(props, new ObjectMapper(),
                host -> new InetAddress[] { InetAddress.getByName("127.0.0.1") });
        assertThrows(LlmException.class, () -> privateDns.resolvePinnedAddresses(
                URI.create("https://node.trycloudflare.com/health")),
                "an allowed tunnel suffix must not bypass resolved-IP validation");

        InetAddress pinned = InetAddress.getByName("1.1.1.1");
        AtomicInteger dnsCalls = new AtomicInteger();
        OllamaClient publicDns = new OllamaClient(props, new ObjectMapper(), host -> {
            dnsCalls.incrementAndGet();
            return new InetAddress[] { pinned };
        });
        assertEquals(pinned, publicDns.resolvePinnedAddresses(
                URI.create("https://node.trycloudflare.com/health"))[0]);
        assertEquals(1, dnsCalls.get(), "each resolver invocation must perform a single DNS lookup");
        OllamaClient mixedDns = new OllamaClient(props, new ObjectMapper(),
                host -> new InetAddress[] { pinned, InetAddress.getByName("169.254.169.254") });
        assertThrows(LlmException.class, () -> mixedDns.resolvePinnedAddresses(
                URI.create("https://node.trycloudflare.com/health")),
                "a mixed public/private RRset must fail closed instead of selecting the public answer");
        InetAddress[] excessiveAnswers = new InetAddress[17];
        java.util.Arrays.fill(excessiveAnswers, pinned);
        OllamaClient excessiveDns = new OllamaClient(props, new ObjectMapper(), host -> excessiveAnswers);
        assertThrows(LlmException.class, () -> excessiveDns.resolvePinnedAddresses(
                URI.create("https://node.trycloudflare.com/health")),
                "an unbounded DNS answer must fail closed");

        OllamaClient defaultClient = new OllamaClient(new AiProperties(), new ObjectMapper());
        assertThrows(LlmException.class,
                () -> defaultClient.resolvePinnedAddresses(URI.create("https://127.0.0.1/health")));
        assertThrows(LlmException.class,
                () -> defaultClient.resolvePinnedAddresses(URI.create("http://127.0.0.1:11434/health")));
    }

    @Test
    void dispatcherEffectiveCapacityScalesDynamicallyWithinBounds() {
        NodePool pool = mock(NodePool.class);
        AiDispatcher dispatcher = new AiDispatcher(
                mock(AiQueueService.class),
                mock(AiTaskProcessor.class),
                mock(AiTaskRepository.class),
                mock(AiCacheService.class),
                pool,
                new AiProperties(),
                mock(StringRedisTemplate.class));

        when(pool.totalCapacity()).thenReturn(0, 15, 32, 80);
        assertEquals(AiDispatcher.MIN_WORKER_CAPACITY, dispatcher.effectiveCapacity());
        assertEquals(15, dispatcher.effectiveCapacity());
        assertEquals(32, dispatcher.effectiveCapacity());
        assertEquals(AiDispatcher.MAX_WORKER_CAPACITY, dispatcher.effectiveCapacity());
    }
}
