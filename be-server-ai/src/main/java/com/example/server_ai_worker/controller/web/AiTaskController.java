package com.example.server_ai_worker.controller.web;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.server_ai_worker.dto.ai.OverviewView;
import com.example.server_ai_worker.dto.ai.TaskCreateRequest;
import com.example.server_ai_worker.dto.ai.TaskView;
import com.example.server_ai_worker.model.jpa.IssueType;
import com.example.server_ai_worker.model.redis.AiTaskStatusCache;
import com.example.server_ai_worker.service.ai.AiTaskService;

/**
 * Endpoint nội bộ (server-to-server) tạo và theo dõi tác vụ AI cho be-web-qbank.
 */
@RestController
@RequestMapping("/web/ai")
public class AiTaskController {

    private final AiTaskService service;

    public AiTaskController(AiTaskService service) {
        this.service = service;
    }

    @PostMapping("/tasks")
    public ResponseEntity<TaskView> create(@RequestBody TaskCreateRequest req) {
        return ResponseEntity.accepted().body(service.submit(req));
    }

    @GetMapping("/tasks")
    public List<TaskView> recent() {
        return service.recentTasks();
    }

    @GetMapping("/tasks/{id}")
    public ResponseEntity<TaskView> one(@PathVariable("id") String id) {
        return service.getTask(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/tasks/{id}/status")
    public ResponseEntity<AiTaskStatusCache> fastStatus(@PathVariable("id") String id) {
        return service.getTaskStatusFast(id)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @GetMapping("/issue-types")
    public List<IssueType> issueTypes() {
        return service.listIssueTypes();
    }

    @GetMapping("/overview")
    public OverviewView overview() {
        return service.overview();
    }
}
