package com.example.be_web_qbank.service.qbank;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.example.be_web_qbank.dto.qbank.AiNodeCheckRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeUpsertRequest;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.qbank.Question;
import com.example.be_web_qbank.model.jpa.qbank.QuestionRevision;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.RestClient;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AiWorkerClientRedactionTest {
    @Test
    void upstreamBodyNeverReachesTheClientOrLogs() throws Exception {
        String marker = "UPSTREAM_PRIVATE_QUESTION_AND_SECRET";
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/web/ai/tasks", exchange -> {
            byte[] body = marker.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(500, body.length);
            try (var output = exchange.getResponseBody()) { output.write(body); }
        });
        server.start();
        Logger logger = (Logger) LoggerFactory.getLogger(AiWorkerClient.class);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        logger.addAppender(logs);
        try {
            AiWorkerClient client = new AiWorkerClient(RestClient.builder(), new ObjectMapper(),
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/api",
                    "internal-test-token", 3000, 3000);
            Question question = mock(Question.class);
            QuestionRevision revision = mock(QuestionRevision.class);
            QBankException failure = assertThrows(QBankException.class,
                    () -> client.submitQuestionCheck(question, revision, 1L));
            assertEquals("AI_WORKER_REJECTED", failure.getCode());
            assertFalse(failure.getMessage().contains(marker));
            assertTrue(logs.list.stream().noneMatch(event -> event.getFormattedMessage().contains(marker)));
        } finally {
            logger.detachAppender(logs);
            logs.stop();
            server.stop(0);
        }
    }

    @Test
    void nodeProxyRejectsInvalidSlotNamesAndRedactsUpstreamErrors() throws Exception {
        String marker = "UPSTREAM_COLAB_BEARER_SECRET_999";
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/web/ai/nodes", exchange -> {
            byte[] body = marker.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(400, body.length);
            try (var output = exchange.getResponseBody()) { output.write(body); }
        });
        server.start();
        Logger logger = (Logger) LoggerFactory.getLogger(AiWorkerClient.class);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        logger.addAppender(logs);
        try {
            AiWorkerClient client = new AiWorkerClient(RestClient.builder(), new ObjectMapper(),
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/api",
                    "internal-test-token", 3000, 3000);
            var badUpsert = new AiNodeUpsertRequest("https://demo.trycloudflare.com", "tok", true, 3);
            assertEquals("INVALID_AI_NODE", assertThrows(QBankException.class,
                    () -> client.upsertNode("../tasks", badUpsert)).getCode());
            assertEquals("INVALID_AI_NODE", assertThrows(QBankException.class,
                    () -> client.removeNode("colab-9")).getCode());

            QBankException failure = assertThrows(QBankException.class,
                    () -> client.checkNode(new AiNodeCheckRequest("https://demo.trycloudflare.com", marker)));
            assertEquals("AI_NODE_INVALID", failure.getCode());
            assertFalse(failure.getMessage().contains(marker));
            assertTrue(logs.list.stream().noneMatch(event -> event.getFormattedMessage().contains(marker)));
        } finally {
            logger.detachAppender(logs);
            logs.stop();
            server.stop(0);
        }
    }
}
