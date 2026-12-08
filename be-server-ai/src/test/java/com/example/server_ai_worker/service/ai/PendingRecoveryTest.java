package com.example.server_ai_worker.service.ai;

import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.repository.jpa.AiTaskRepository;
import com.example.server_ai_worker.service.redis.AiQueueService;
import com.example.server_ai_worker.service.redis.AiCacheService;
import com.example.server_ai_worker.enums.AiTaskStatus;
import com.example.server_ai_worker.enums.AiTaskType;
import com.example.server_ai_worker.model.jpa.AiTask;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import java.time.Duration;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class PendingRecoveryTest {
    @Test
    void recoversPendingWithDistributedThrottleAndRotatingCursor() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiQueueService queue = mock(AiQueueService.class);
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked") ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(tasks.findPendingForRecovery("")).thenReturn(List.of("a", "b"));
        when(tasks.findPendingForRecovery("b")).thenReturn(List.of());
        when(values.setIfAbsent(eq("ai:pending-recovery:a"), eq("1"), any(Duration.class))).thenReturn(true, false);
        when(values.setIfAbsent(eq("ai:pending-recovery:b"), eq("1"), any(Duration.class))).thenReturn(false);
        AiDispatcher dispatcher = new AiDispatcher(queue, mock(AiTaskProcessor.class), tasks,
                mock(AiCacheService.class), mock(NodePool.class), new AiProperties(), redis);
        dispatcher.recoverPending();
        dispatcher.recoverPending(); // end of scan resets cursor
        dispatcher.recoverPending(); // active marker suppresses duplicate recovery
        verify(queue).push("a");
        verify(queue, never()).push("b");
        verify(tasks, times(2)).findPendingForRecovery("");
    }
    @Test
    void enqueueFailureIsRetriedAfterMarkerExpires() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiQueueService queue = mock(AiQueueService.class);
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked") ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(tasks.findPendingForRecovery("")).thenReturn(List.of("a"));
        when(tasks.findPendingForRecovery("a")).thenReturn(List.of());
        when(values.setIfAbsent(eq("ai:pending-recovery:a"), eq("1"), any(Duration.class)))
                .thenReturn(true, false, true); // expiry happens between second and third claims
        doThrow(new IllegalStateException("Redis push failed")).doNothing().when(queue).push("a");
        AiDispatcher dispatcher = new AiDispatcher(queue, mock(AiTaskProcessor.class), tasks,
                mock(AiCacheService.class), mock(NodePool.class), new AiProperties(), redis);
        assertThrows(IllegalStateException.class, dispatcher::recoverPending);
        dispatcher.recoverPending(); // marker still present, cursor advances
        dispatcher.recoverPending(); // end of scan resets cursor
        dispatcher.recoverPending(); // marker expired, another enqueue
        verify(queue, times(2)).push("a");
    }

    @Test
    void expiresOldPendingTasksEvenWithoutNodesButNotConcurrentClaims() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiQueueService queue = mock(AiQueueService.class);
        AiCacheService cache = mock(AiCacheService.class);
        AiProperties props = new AiProperties();
        props.getOrchestrator().setMaxWait(Duration.ofMinutes(10));
        AiTask first = mock(AiTask.class);
        AiTask claimed = mock(AiTask.class);
        when(first.getTaskType()).thenReturn(AiTaskType.NL_SEARCH);
        when(first.getAttemptCount()).thenReturn(1);
        when(tasks.findExpiredPendingIds(600L)).thenReturn(List.of("a", "b"));
        when(tasks.findById("a")).thenReturn(java.util.Optional.of(first));
        when(tasks.findById("b")).thenReturn(java.util.Optional.of(claimed));
        when(tasks.expirePending("a", 600L)).thenReturn(1);
        when(tasks.expirePending("b", 600L)).thenReturn(0); // claimed between select and update
        AiDispatcher dispatcher = new AiDispatcher(queue, mock(AiTaskProcessor.class), tasks,
                cache, mock(NodePool.class), props, mock(StringRedisTemplate.class));
        dispatcher.expirePending();
        verify(cache, never()).putStatus(anyString(), any(), any(), any(), any());
        verify(queue).publishDone("a", "failed");
        verify(queue, never()).publishDone(eq("b"), anyString());
    }

    @Test
    void oldSweepSnapshotCannotPublishOrRequeueWhenConditionalUpdatesLose() {
        AiTaskRepository tasks = mock(AiTaskRepository.class);
        AiQueueService queue = mock(AiQueueService.class);
        when(tasks.findStuckRunningIds(anyLong())).thenReturn(List.of("job"));
        // Both guarded updates lose because a fresh claim/retry changed started_at.
        when(tasks.requeueExpired(eq("job"), anyLong(), anyInt(), anyString(), anyString())).thenReturn(0);
        when(tasks.failExpired(eq("job"), anyLong(), anyInt(), anyString(), anyString())).thenReturn(0);
        AiDispatcher dispatcher = new AiDispatcher(queue, mock(AiTaskProcessor.class), tasks,
                mock(AiCacheService.class), mock(NodePool.class), new AiProperties(), mock(StringRedisTemplate.class));
        dispatcher.sweepStuck();
        verify(queue, never()).push("job");
        verify(queue, never()).publishDone(eq("job"), anyString());
    }

}
