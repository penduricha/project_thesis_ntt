package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.dto.qbank.AiNodeCheckRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeCheckResponse;
import com.example.be_web_qbank.dto.qbank.AiNodeUpsertRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeView;
import com.example.be_web_qbank.exception.qbank.QBankException;
import com.example.be_web_qbank.model.jpa.qbank.Question;
import com.example.be_web_qbank.model.jpa.qbank.QuestionRevision;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Cầu nối Server 1 (be-web-qbank) -> Server 2 (be-server-ai):
 * <ul>
 *   <li>{@code POST /web/ai/tasks}: gửi yêu cầu kiểm định câu hỏi.</li>
 *   <li>{@code /web/ai/nodes/**}: proxy quản trị 5 slot node Colab (chỉ ROLE_ADMIN).</li>
 * </ul>
 *
 * <p>Chưa cấu hình {@code app.ai-worker.base-url} thì coi như tắt: trả 503 với mã
 * AI_WORKER_NOT_CONFIGURED chứ không tạo task "treo" không ai xử lý.</p>
 */
@Slf4j
@Component
public class AiWorkerClient {

    private static final String CREATE_TASK_PATH = "/web/ai/tasks";
    private static final String NODES_PATH = "/web/ai/nodes";
    private static final String INTERNAL_TOKEN_HEADER = "X-Internal-Token";
    private static final Pattern NODE_NAME_PATTERN = Pattern.compile("^colab-[1-5]$");
    private static final TypeReference<List<AiNodeView>> NODE_LIST_TYPE = new TypeReference<>() {
    };

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final String internalToken;

    public AiWorkerClient(RestClient.Builder builder,
                          ObjectMapper objectMapper,
                          @Value("${app.ai-worker.base-url:}") String baseUrl,
                          @Value("${app.ai-worker.internal-token:}") String internalToken,
                          @Value("${app.ai-worker.connect-timeout-ms:3000}") int connectTimeoutMs,
                          @Value("${app.ai-worker.read-timeout-ms:20000}") int readTimeoutMs) {
        this.objectMapper = objectMapper;
        this.internalToken = internalToken == null ? "" : internalToken.trim();
        if (baseUrl != null && !baseUrl.isBlank() && this.internalToken.isBlank()) {
            throw new IllegalStateException(
                    "app.ai-worker.internal-token phải được cấu hình khi app.ai-worker.base-url đã được thiết lập.");
        }
        String url = baseUrl == null ? "" : baseUrl.trim();
        if (url.isEmpty()) {
            this.restClient = null;
        } else {
            SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
            factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
            factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));
            this.restClient = builder.clone().baseUrl(url).requestFactory(factory).build();
        }
    }

    public boolean isConfigured() {
        return restClient != null;
    }

    /** Kết quả tối thiểu cần cho giao diện. */
    public record WorkerTask(String taskId, String taskType, String status) {
    }

    /**
     * Gửi yêu cầu kiểm định 1 câu hỏi theo ĐÚNG revision đã chốt: inputJson lấy nguyên văn
     * snapshot_json của revision, nên AI không bao giờ đọc "câu hỏi hiện tại" khác bản đã gửi.
     */
    public WorkerTask submitQuestionCheck(Question question, QuestionRevision revision, Long adminId) {
        RestClient client = requireClient();

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("taskType", "question_check");
        payload.put("questionId", question.getQuestionId());
        payload.put("questionRevisionId", revision.getRevisionId());
        payload.put("createdBy", adminId);
        payload.put("inputJson", revision.getSnapshotJson());

        try {
            String raw = client.post()
                    .uri(CREATE_TASK_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(INTERNAL_TOKEN_HEADER, internalToken)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
            JsonNode node = raw == null ? null : objectMapper.readTree(raw);
            if (node == null || node.path("taskId").asText("").isBlank()) {
                throw QBankException.serviceUnavailable("AI_WORKER_BAD_RESPONSE",
                        "Server 2 không trả taskId hợp lệ.");
            }
            return new WorkerTask(
                    node.path("taskId").asText(),
                    node.path("taskType").asText("question_check"),
                    node.path("status").asText("pending"));
        } catch (ResourceAccessException e) {
            // Exception text can contain an upstream URL, request details or credentials.
            log.warn("AI worker không truy cập được ({}).", e.getClass().getSimpleName());
            throw QBankException.serviceUnavailable("AI_WORKER_UNAVAILABLE",
                    "Không nhận được phản hồi từ AI worker; task có thể đã được tạo. Kiểm tra trạng thái trước khi thử lại.");
        } catch (RestClientResponseException e) {
            // Do not log or return arbitrary upstream bodies: they may contain secrets or question data.
            log.warn("AI worker từ chối yêu cầu với HTTP {}.", e.getStatusCode().value());
            throw QBankException.serviceUnavailable("AI_WORKER_REJECTED",
                    "Server 2 từ chối yêu cầu. Vui lòng liên hệ quản trị viên.");
        } catch (QBankException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Lỗi khi gọi AI worker ({}).", e.getClass().getSimpleName());
            throw QBankException.serviceUnavailable("AI_WORKER_ERROR", "Lỗi khi gọi Server 2.");
        }
    }

    /** Lấy danh sách trạng thái 5 slot node Colab (không bao giờ trả token). */
    public List<AiNodeView> listNodes() {
        RestClient client = requireClient();
        try {
            String raw = client.get()
                    .uri(NODES_PATH)
                    .header(INTERNAL_TOKEN_HEADER, internalToken)
                    .retrieve()
                    .body(String.class);
            if (raw == null || raw.isBlank()) {
                return List.of();
            }
            return objectMapper.readValue(raw, NODE_LIST_TYPE);
        } catch (Exception e) {
            throw mapNodeError(e);
        }
    }

    /** Cập nhật cấu hình một slot colab-1..colab-5 trên be-server-ai. */
    public AiNodeView upsertNode(String name, AiNodeUpsertRequest request) {
        String validName = requireValidNodeName(name);
        if (request == null) {
            throw QBankException.badRequest("AI_NODE_INVALID", "Thiếu thông tin cấu hình node.");
        }
        RestClient client = requireClient();
        try {
            String raw = client.put()
                    .uri(NODES_PATH + "/{name}", validName)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(INTERNAL_TOKEN_HEADER, internalToken)
                    .body(request)
                    .retrieve()
                    .body(String.class);
            if (raw == null || raw.isBlank()) {
                throw QBankException.serviceUnavailable("AI_WORKER_BAD_RESPONSE",
                        "Server 2 không trả trạng thái node hợp lệ.");
            }
            return objectMapper.readValue(raw, AiNodeView.class);
        } catch (Exception e) {
            throw mapNodeError(e);
        }
    }

    /** Xóa URL & token của một slot colab-1..colab-5 trên be-server-ai. */
    public AiNodeView removeNode(String name) {
        String validName = requireValidNodeName(name);
        RestClient client = requireClient();
        try {
            String raw = client.delete()
                    .uri(NODES_PATH + "/{name}", validName)
                    .header(INTERNAL_TOKEN_HEADER, internalToken)
                    .retrieve()
                    .body(String.class);
            if (raw == null || raw.isBlank()) {
                throw QBankException.serviceUnavailable("AI_WORKER_BAD_RESPONSE",
                        "Server 2 không trả trạng thái node hợp lệ.");
            }
            return objectMapper.readValue(raw, AiNodeView.class);
        } catch (Exception e) {
            throw mapNodeError(e);
        }
    }

    /** Nhờ be-server-ai kiểm tra kết nối HTTPS + Bearer token + model tới một node Colab. */
    public AiNodeCheckResponse checkNode(AiNodeCheckRequest request) {
        if (request == null) {
            throw QBankException.badRequest("AI_NODE_INVALID", "Thiếu URL hoặc token để kiểm tra node.");
        }
        RestClient client = requireClient();
        try {
            String raw = client.post()
                    .uri(NODES_PATH + "/check")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(INTERNAL_TOKEN_HEADER, internalToken)
                    .body(request)
                    .retrieve()
                    .body(String.class);
            if (raw == null || raw.isBlank()) {
                throw QBankException.serviceUnavailable("AI_WORKER_BAD_RESPONSE",
                        "Server 2 không trả kết quả kiểm tra node hợp lệ.");
            }
            return objectMapper.readValue(raw, AiNodeCheckResponse.class);
        } catch (Exception e) {
            throw mapNodeError(e);
        }
    }

    private RestClient requireClient() {
        if (restClient == null) {
            throw QBankException.serviceUnavailable("AI_WORKER_NOT_CONFIGURED",
                    "Chưa cấu hình app.ai-worker.base-url (Server 2).");
        }
        return restClient;
    }

    private static String requireValidNodeName(String name) {
        if (name == null || !NODE_NAME_PATTERN.matcher(name).matches()) {
            throw QBankException.badRequest("INVALID_AI_NODE",
                    "Tên node không hợp lệ. Chỉ hỗ trợ colab-1 đến colab-5.");
        }
        return name;
    }

    private QBankException mapNodeError(Exception e) {
        if (e instanceof QBankException qbe) {
            return qbe;
        }
        if (e instanceof ResourceAccessException) {
            log.warn("AI worker không truy cập được khi quản lý node ({}).", e.getClass().getSimpleName());
            return QBankException.serviceUnavailable("AI_WORKER_UNAVAILABLE",
                    "Không kết nối được tới Server 2 (be-server-ai).");
        }
        if (e instanceof RestClientResponseException rre) {
            int code = rre.getStatusCode().value();
            // Không log hoặc trả nguyên văn body upstream vì có thể chứa bí mật/token.
            log.warn("AI worker từ chối thao tác node với HTTP {}.", code);
            if (code == 400) {
                return QBankException.badRequest("AI_NODE_INVALID",
                        "Cấu hình node không hợp lệ. Kiểm tra URL https://*.trycloudflare.com và token.");
            }
            return QBankException.serviceUnavailable("AI_WORKER_REJECTED",
                    "Server 2 từ chối yêu cầu. Vui lòng liên hệ quản trị viên.");
        }
        log.warn("Lỗi khi gọi API quản lý node trên AI worker ({}).", e.getClass().getSimpleName());
        return QBankException.serviceUnavailable("AI_WORKER_ERROR", "Lỗi khi gọi Server 2.");
    }
}
