package com.example.server_ai_worker.service.ai;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.ProxySelector;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.dto.ai.NodeCheckResponse;
import com.example.server_ai_worker.enums.AiErrorCode;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * Gọi node Colab qua HTTPS: POST {url}/api/chat với Authorization: Bearer {token}.
 * Kiểm tra node bằng GET /health và POST /api/chat ("{}"), đồng thời thu thập cơ hội
 * modelDigest / runtimeVersion từ /health, /api/tags, /api/version nếu proxy có mở.
 *
 * <p>Bảo vệ phòng thủ nhiều lớp:
 * <ul>
 *   <li>Không ghi token hoặc nội dung đề thi đầy đủ vào thông báo lỗi.</li>
 *   <li>Không theo HTTP redirect ({@link HttpClient.Redirect#NEVER}).</li>
 *   <li>Giới hạn dung lượng thân phản hồi ({@code ai.llm.max-response-bytes}, mặc định 4 MiB) chống OOM.</li>
 *   <li>Giới hạn kích thước LRU {@code metaCache} ({@value #META_CACHE_MAX_ENTRIES} mục) khi URL tunnel đổi liên tục.</li>
 *   <li>Resolve DNS một lần, fail closed nếu RRset có IP mà classifier xem là non-public (private, link-local, CGNAT, multicast, reserved/documentation ranges) hoặc có trên 16 câu trả lời; chỉ thử IP đã duyệt, còn TLS dùng hostname gốc để SNI/kiểm tra certificate.</li>
 * </ul>
 */
@Component
public class OllamaClient {

    private static final Logger log = LoggerFactory.getLogger(OllamaClient.class);
    private static final long META_CACHE_TTL_MS = 10 * 60 * 1000L;
    static final int META_CACHE_MAX_ENTRIES = 64;
    private static final int PROBE_MAX_BYTES = 256 * 1024;
    private static final int MIN_MAX_RESPONSE_BYTES = 1024;

    private record NodeMeta(String modelDigest, String runtimeVersion, long fetchedAtMs) {
        boolean isFresh() {
            return System.currentTimeMillis() - fetchedAtMs < META_CACHE_TTL_MS;
        }
    }

    private record BoundedResponse(int statusCode, String body) {
    }

    @FunctionalInterface
    interface AddressResolver {
        InetAddress[] resolveAll(String host) throws UnknownHostException;
    }

    private final AiProperties props;
    private final ObjectMapper json;
    private final AddressResolver addressResolver;
    private final Map<String, NodeMeta> metaCache = Collections.synchronizedMap(
            new LinkedHashMap<>(META_CACHE_MAX_ENTRIES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, NodeMeta> eldest) {
                    return size() > META_CACHE_MAX_ENTRIES;
                }
            });

    public OllamaClient(AiProperties props, ObjectMapper json) {
        this(props, json, InetAddress::getAllByName);
    }

    OllamaClient(AiProperties props, ObjectMapper json, AddressResolver addressResolver) {
        this.props = props;
        this.json = json;
        this.addressResolver = addressResolver;
    }

    public ChatResult chat(String baseUrl, String token, ChatSpec spec) {
        AiProperties.Llm llm = props.getLlm();
        String body = buildChatBody(spec);
        HttpRequest req = HttpRequest.newBuilder(uri(baseUrl + "/api/chat"))
                .timeout(llm.getReadTimeout())
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                .build();

        long t0 = System.nanoTime();
        BoundedResponse res = send(req, effectiveMaxResponseBytes());
        long wallMs = (System.nanoTime() - t0) / 1_000_000;
        int sc = res.statusCode();
        String raw = res.body() == null ? "" : res.body();

        if (sc == 401 || sc == 403) {
            throw new LlmException(AiErrorCode.LLM_UNAUTHORIZED, "Node từ chối token (HTTP " + sc + ").");
        }
        if (sc == 404 || sc == 530) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE,
                    "Node không còn phản hồi (HTTP " + sc + "). Colab đã tắt hoặc URL đã đổi.");
        }
        if (sc == 504 || sc == 524) {
            throw new LlmException(AiErrorCode.LLM_TIMEOUT,
                    "Cloudflare báo quá thời gian chờ (HTTP " + sc + ").");
        }
        if (sc == 429 || sc >= 500) {
            throw new LlmException(AiErrorCode.LLM_HTTP_5XX,
                    "Node trả HTTP " + sc + ": " + snippet(raw));
        }
        if (sc >= 400) {
            throw new LlmException(AiErrorCode.LLM_BAD_REQUEST,
                    "Node từ chối yêu cầu (HTTP " + sc + "): " + snippet(raw));
        }

        JsonNode root;
        try {
            root = json.readTree(raw);
        } catch (JsonProcessingException e) {
            throw new LlmException(AiErrorCode.LLM_BAD_JSON,
                    "Phản hồi của node không phải JSON.", raw, false);
        }

        String content = root.path("message").path("content").asText(null);
        if (content == null || content.isBlank()) {
            throw new LlmException(AiErrorCode.LLM_BAD_JSON,
                    "Phản hồi Ollama thiếu message.content.", raw, false);
        }

        NodeMeta meta = resolveMetadata(baseUrl, token, root);
        return new ChatResult(
                content,
                raw,
                trimTo(root.path("model").asText(llm.getModel()), 100),
                meta.modelDigest(),
                meta.runtimeVersion(),
                root.path("eval_count").asInt(0),
                root.path("eval_duration").asLong(0L),
                root.path("prompt_eval_count").asInt(0),
                root.path("total_duration").asLong(0L),
                root.path("done_reason").asText(""),
                wallMs);
    }

    /**
     * Kiểm tra node mà không nạp mô hình:
     * 1) GET /health (kiểm tra kết nối + đọc metadata nếu có);
     * 2) POST /api/chat với thân "{}" (xác thực Bearer token trước khi Ollama đọc body);
     * 3) Thử nhẹ /api/tags & /api/version để lấy modelDigest/runtimeVersion (không bắt buộc proxy phải mở).
     */
    public NodeCheckResponse check(String baseUrl, String token) {
        long t0 = System.nanoTime();
        BoundedResponse healthRes;
        try {
            healthRes = send(HttpRequest.newBuilder(uri(baseUrl + "/health"))
                    .timeout(Duration.ofSeconds(10))
                    .header("Accept", "application/json")
                    .GET()
                    .build(), PROBE_MAX_BYTES);
        } catch (LlmException e) {
            return new NodeCheckResponse(false, false, null, null, null, null, e.getMessage());
        }
        long ms = (System.nanoTime() - t0) / 1_000_000;
        if (healthRes.statusCode() != 200) {
            return new NodeCheckResponse(false, false, null, ms, null, null,
                    "Node trả HTTP " + healthRes.statusCode() + ". Colab đã tắt hoặc URL đã đổi.");
        }

        String healthDigest = null;
        String healthVersion = null;
        try {
            if (healthRes.body() != null && !healthRes.body().isBlank()) {
                JsonNode h = json.readTree(healthRes.body());
                healthDigest = normalizeDigest(textOrNull(h, "model_digest", "digest"));
                healthVersion = trimTo(textOrNull(h, "runtime_version", "ollama_version"), 30);
            }
        } catch (Exception ignored) {
        }

        try {
            int sc = send(HttpRequest.newBuilder(uri(baseUrl + "/api/chat"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Authorization", "Bearer " + token)
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{}", StandardCharsets.UTF_8))
                    .build(), PROBE_MAX_BYTES).statusCode();
            if (sc == 401 || sc == 403) {
                return new NodeCheckResponse(true, false, null, ms, null, null,
                        "Token bị từ chối (HTTP " + sc + ").");
            }
            if (sc >= 500) {
                return new NodeCheckResponse(true, true, null, ms, null, null,
                        "Token đúng nhưng proxy trả HTTP " + sc + ". Ollama trên Colab có thể chưa chạy.");
            }

            TagProbe tags = probeTagsQuietly(baseUrl, token);
            String version = healthVersion != null ? healthVersion : probeVersionQuietly(baseUrl, token);
            String digest = healthDigest != null ? healthDigest : tags.digest();
            if (digest != null || version != null) {
                putMeta(baseUrl, new NodeMeta(digest, version, System.currentTimeMillis()));
            }
            return new NodeCheckResponse(true, true, tags.modelPresent(), ms, digest, version, null);
        } catch (LlmException e) {
            return new NodeCheckResponse(false, false, null, ms, null, null, e.getMessage());
        }
    }

    private NodeMeta resolveMetadata(String baseUrl, String token, JsonNode chatRoot) {
        NodeMeta cached = metaCache.get(baseUrl);
        if (cached != null && cached.isFresh()) {
            return cached;
        }
        String digest = normalizeDigest(textOrNull(chatRoot, "model_digest", "digest"));
        if (digest == null) {
            digest = probeTagsQuietly(baseUrl, token).digest();
        }
        String version = probeVersionQuietly(baseUrl, token);
        NodeMeta meta = new NodeMeta(digest, version, System.currentTimeMillis());
        putMeta(baseUrl, meta);
        return meta;
    }

    void putMetaForTest(String baseUrl, String digest, String version) {
        putMeta(baseUrl, new NodeMeta(digest, version, System.currentTimeMillis()));
    }

    int metaCacheSize() {
        return metaCache.size();
    }

    private void putMeta(String baseUrl, NodeMeta meta) {
        metaCache.put(baseUrl, meta);
    }

    private record TagProbe(Boolean modelPresent, String digest) {
    }

    private TagProbe probeTagsQuietly(String baseUrl, String token) {
        try {
            BoundedResponse res = send(
                    HttpRequest.newBuilder(uri(baseUrl + "/api/tags"))
                            .timeout(Duration.ofSeconds(2))
                            .header("Authorization", "Bearer " + token)
                            .header("Accept", "application/json")
                            .GET()
                            .build(),
                    PROBE_MAX_BYTES);
            if (res.statusCode() >= 200 && res.statusCode() < 300 && res.body() != null) {
                JsonNode root = json.readTree(res.body());
                String wanted = props.getLlm().getModel();
                for (JsonNode m : root.path("models")) {
                    String name = m.path("name").asText("");
                    if (wanted.equals(name) || name.startsWith(wanted)) {
                        return new TagProbe(true, normalizeDigest(m.path("digest").asText(null)));
                    }
                }
                return new TagProbe(false, null);
            }
        } catch (Exception e) {
            log.debug("Bỏ qua probe /api/tags trên {}: {}", baseUrl, e.getMessage());
        }
        return new TagProbe(null, null);
    }

    private String probeVersionQuietly(String baseUrl, String token) {
        try {
            BoundedResponse res = send(
                    HttpRequest.newBuilder(uri(baseUrl + "/api/version"))
                            .timeout(Duration.ofSeconds(2))
                            .header("Authorization", "Bearer " + token)
                            .header("Accept", "application/json")
                            .GET()
                            .build(),
                    PROBE_MAX_BYTES);
            if (res.statusCode() >= 200 && res.statusCode() < 300 && res.body() != null) {
                String ver = json.readTree(res.body()).path("version").asText(null);
                return ver == null || ver.isBlank() ? null : trimTo("ollama/" + ver.trim(), 30);
            }
        } catch (Exception e) {
            log.debug("Bỏ qua probe /api/version trên {}: {}", baseUrl, e.getMessage());
        }
        return null;
    }

    private String buildChatBody(ChatSpec spec) {
        try {
            AiProperties.Llm llm = props.getLlm();
            ObjectNode root = json.createObjectNode();
            root.put("model", llm.getModel());
            ArrayNode messages = root.putArray("messages");
            messages.addObject().put("role", "system").put("content", spec.systemPrompt());
            messages.addObject().put("role", "user").put("content", spec.userPrompt());
            root.set("format", json.readTree(spec.formatSchemaJson()));
            root.put("stream", false);
            root.put("keep_alive", llm.getKeepAlive());

            ObjectNode options = root.putObject("options");
            options.put("num_ctx", spec.options().getNumCtx());
            options.put("num_predict", spec.options().getNumPredict());
            options.put("temperature", spec.options().getTemperature());
            if (spec.options().getSeed() != null) {
                options.put("seed", spec.options().getSeed());
            }
            return json.writeValueAsString(root);
        } catch (Exception e) {
            throw new LlmException(AiErrorCode.INTERNAL_ERROR, "Không tạo được JSON yêu cầu.");
        }
    }

    private int effectiveMaxResponseBytes() {
        return Math.max(MIN_MAX_RESPONSE_BYTES, props.getLlm().getMaxResponseBytes());
    }

    private BoundedResponse send(HttpRequest req, int maxBytes) {
        URI target = req.uri();
        InetAddress[] pinnedAddresses = resolvePinnedAddresses(target);
        int targetPort = target.getPort() == -1 ? 443 : target.getPort();
        AiProperties.Llm llm = props.getLlm();
        try (PinnedHttpsProxy proxy = new PinnedHttpsProxy(
                target.getHost(), targetPort, pinnedAddresses, llm.getConnectTimeout())) {
            // The URI remains the hostname so JDK TLS sends SNI and verifies the
            // certificate for that hostname. The relay tries only vetted addresses
            // from this single DNS answer; it never resolves the hostname again.
            HttpClient pinnedHttp = HttpClient.newBuilder()
                    .connectTimeout(llm.getConnectTimeout())
                    .version(HttpClient.Version.HTTP_1_1)
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .proxy(ProxySelector.of(proxy.proxyAddress()))
                    .build();
            HttpResponse<InputStream> res = pinnedHttp.send(req, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream bodyStream = res.body()) {
                String text = bodyStream == null ? "" : readBoundedUtf8(bodyStream, maxBytes);
                return new BoundedResponse(res.statusCode(), text);
            }
        } catch (LlmException e) {
            throw e;
        } catch (HttpConnectTimeoutException e) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE,
                    "Không kết nối được tới node (quá thời gian kết nối).");
        } catch (HttpTimeoutException e) {
            throw new LlmException(AiErrorCode.LLM_TIMEOUT, "Node không trả lời kịp.");
        } catch (IOException e) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE,
                    "Không kết nối được tới node (" + e.getClass().getSimpleName() + ").");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new LlmException(AiErrorCode.INTERNAL_ERROR, "Lượt gọi AI bị ngắt khi tắt hệ thống.");
        }
    }

    InetAddress[] resolvePinnedAddresses(URI target) {
        if (!"https".equalsIgnoreCase(target.getScheme()) ||
                (target.getPort() != -1 && target.getPort() != 443)) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "Node phải dùng HTTPS cổng 443.");
        }
        String host = target.getHost();
        if (host == null || host.isBlank()) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "URL node thiếu hostname.");
        }
        if (!NodePool.hostMatchesAllowedSuffixes(host, props.getLlm().getAllowedHostSuffixes())) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "Hostname node không thuộc allowlist.");
        }
        InetAddress[] resolvedAddresses;
        try {
            resolvedAddresses = addressResolver.resolveAll(host.toLowerCase(Locale.ROOT));
        } catch (UnknownHostException e) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE,
                    "Không kết nối được tới node (UnknownHostException).");
        }
        if (resolvedAddresses == null || resolvedAddresses.length == 0) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "Không phân giải được địa chỉ node.");
        }
        if (resolvedAddresses.length > PinnedHttpsProxy.MAX_PINNED_ADDRESSES) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "DNS node trả về quá nhiều địa chỉ.");
        }
        InetAddress[] addresses = resolvedAddresses.clone();
        for (InetAddress address : addresses) {
            if (isDisallowedAddress(address)) {
                throw new LlmException(AiErrorCode.LLM_UNREACHABLE,
                        "Từ chối kết nối tới địa chỉ IP nội bộ/không công khai theo chính sách worker.");
            }
        }
        // Keep only the vetted answer set. The relay may try these addresses, but
        // never resolves the hostname again and rejects no address at connect time.
        return addresses;
    }

    static boolean isDisallowedAddress(InetAddress address) {
        if (address == null || address.isAnyLocalAddress() || address.isLoopbackAddress()
                || address.isLinkLocalAddress() || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] raw = address.getAddress();
        if (raw.length == 4) {
            int a = raw[0] & 0xFF;
            int b = raw[1] & 0xFF;
            int c = raw[2] & 0xFF;
            if (a == 0 || a == 10 || a == 127 || a >= 224 ||
                    (a == 100 && (b & 0xC0) == 64) ||
                    (a == 169 && b == 254) ||
                    (a == 172 && b >= 16 && b <= 31) ||
                    (a == 192 && b == 168) ||
                    (a == 192 && b == 0 && (c == 0 || c == 2)) ||
                    (a == 192 && b == 88 && c == 99) ||
                    (a == 198 && (b == 18 || b == 19)) ||
                    (a == 198 && b == 51 && c == 100) ||
                    (a == 203 && b == 0 && c == 113)) {
                return true;
            }
            return false;
        }
        if (raw.length == 16) {
            // Reject IPv4-mapped, ULA, non-global, IETF special-purpose,
            // documentation and 6to4 IPv6 ranges. Only ordinary global-unicast
            // 2000::/3 addresses remain eligible for the pinned socket.
            boolean ipv4Mapped = true;
            for (int i = 0; i < 10; i++) ipv4Mapped &= raw[i] == 0;
            ipv4Mapped &= (raw[10] & 0xFF) == 0xFF && (raw[11] & 0xFF) == 0xFF;
            boolean globalUnicast = (raw[0] & 0xE0) == 0x20;
            boolean ietfSpecial = (raw[0] & 0xFF) == 0x20 && (raw[1] & 0xFF) == 0x01
                    && (raw[2] & 0xFF) <= 0x01;
            boolean documentation = (raw[0] & 0xFF) == 0x20 && (raw[1] & 0xFF) == 0x01
                    && (raw[2] & 0xFF) == 0x0D && (raw[3] & 0xFF) == 0xB8;
            boolean sixToFour = (raw[0] & 0xFF) == 0x20 && (raw[1] & 0xFF) == 0x02;
            boolean documentationPrefix = (raw[0] & 0xFF) == 0x3F && (raw[1] & 0xFF) == 0xFF
                    && (raw[2] & 0xF0) == 0x00;
            return ipv4Mapped || !globalUnicast || ietfSpecial || documentation || sixToFour || documentationPrefix;
        }
        return true;
    }

    static String readBoundedUtf8(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.min(maxBytes, 8192));
        byte[] buf = new byte[8192];
        int total = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
            total += n;
            if (total > maxBytes) {
                throw new LlmException(AiErrorCode.LLM_BAD_JSON,
                        "Phản hồi từ node vượt quá giới hạn " + maxBytes + " byte.");
            }
            out.write(buf, 0, n);
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    private static URI uri(String url) {
        try {
            return URI.create(url);
        } catch (IllegalArgumentException e) {
            throw new LlmException(AiErrorCode.LLM_UNREACHABLE, "URL node không đúng dạng.");
        }
    }

    static String normalizeDigest(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String cleaned = raw.trim().toLowerCase(Locale.ROOT);
        if (cleaned.startsWith("sha256:")) {
            cleaned = cleaned.substring("sha256:".length());
        }
        if (cleaned.length() > 64) {
            cleaned = cleaned.substring(0, 64);
        }
        return cleaned.isEmpty() ? null : cleaned;
    }

    private static String textOrNull(JsonNode node, String k1, String k2) {
        if (node == null) {
            return null;
        }
        JsonNode a = node.get(k1);
        if (a != null && a.isTextual() && !a.asText().isBlank()) {
            return a.asText().trim();
        }
        JsonNode b = node.get(k2);
        if (b != null && b.isTextual() && !b.asText().isBlank()) {
            return b.asText().trim();
        }
        return null;
    }

    private static String trimTo(String raw, int maxLen) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String s = raw.trim();
        return s.length() <= maxLen ? s : s.substring(0, maxLen);
    }

    private static String snippet(String s) {
        if (s == null) {
            return "";
        }
        String one = s.replaceAll("\\s+", " ").trim();
        return one.length() > 300 ? one.substring(0, 300) + "…" : one;
    }
}
