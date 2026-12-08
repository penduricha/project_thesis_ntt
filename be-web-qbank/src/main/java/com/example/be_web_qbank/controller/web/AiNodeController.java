package com.example.be_web_qbank.controller.web;

import com.example.be_web_qbank.dto.qbank.AiNodeCheckRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeCheckResponse;
import com.example.be_web_qbank.dto.qbank.AiNodeUpsertRequest;
import com.example.be_web_qbank.dto.qbank.AiNodeView;
import com.example.be_web_qbank.service.qbank.AiWorkerClient;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Proxy quản trị node Colab/Ollama cho qbank-console-vue3 (chỉ ROLE_ADMIN).
 *
 * <p>Trình duyệt không bao giờ giữ {@code X-Internal-Token} hoặc gọi trực tiếp {@code be-server-ai};
 * mọi thao tác xem/cập nhật/kiểm tra/xóa slot {@code colab-1..colab-5} đi qua endpoint này để
 * {@code be-web-qbank} xác thực phiên quản trị viên rồi chuyển tiếp server-to-server.</p>
 */
@RestController
@RequestMapping("/web/admin/ai/nodes")
@PreAuthorize(WebRoles.ADMIN)
public class AiNodeController {

    private final AiWorkerClient workerClient;

    public AiNodeController(AiWorkerClient workerClient) {
        this.workerClient = workerClient;
    }

    @GetMapping
    public List<AiNodeView> list() {
        return workerClient.listNodes();
    }

    @PutMapping("/{name}")
    public AiNodeView upsert(@PathVariable("name") String name,
                             @Valid @RequestBody AiNodeUpsertRequest request) {
        return workerClient.upsertNode(name, request);
    }

    @DeleteMapping("/{name}")
    public AiNodeView remove(@PathVariable("name") String name) {
        return workerClient.removeNode(name);
    }

    @PostMapping("/check")
    public AiNodeCheckResponse check(@Valid @RequestBody AiNodeCheckRequest request) {
        return workerClient.checkNode(request);
    }
}
