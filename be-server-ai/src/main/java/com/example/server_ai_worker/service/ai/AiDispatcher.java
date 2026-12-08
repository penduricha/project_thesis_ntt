package com.example.server_ai_worker.service.ai;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.enums.AiErrorCode;
import com.example.server_ai_worker.enums.AiTaskStatus;
import com.example.server_ai_worker.model.jpa.AiTask;
import com.example.server_ai_worker.repository.jpa.AiTaskRepository;
import com.example.server_ai_worker.service.redis.AiCacheService;
import com.example.server_ai_worker.service.redis.AiQueueService;

/**
 * Vòng lặp điều phối trung tâm: giữ slot đồng thời động theo {@link NodePool#totalCapacity()}
 * (tối thiểu 4, tối đa 40 = 5 slot Colab × max 8 concurrency) trước khi rút task từ {@code ai:queue}.
 * Khi quản trị viên thay đổi {@code maxConcurrency} lúc runtime, sức chứa tự co giãn mà không
 * cần restart container; luồng nhàn rỗi tự thu hồi sau 60 giây.
 * Định kỳ quét các task bị kẹt ở {@code running} quá lâu và làm mới heartbeat node trên Redis.
 */
@Component
public class AiDispatcher implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(AiDispatcher.class);
    static final int MIN_WORKER_CAPACITY = 4;
    static final int MAX_WORKER_CAPACITY = 40; // 5 node Colab × tối đa 8 luồng/node
    private static final long SLOT_RECHECK_MS = 500L;

    private final AiQueueService queue;
    private final AiTaskProcessor processor;
    private final AiTaskRepository tasks;
    private final AiCacheService cache;
    private final NodePool nodePool;
    private final AiProperties props;
    private final StringRedisTemplate redis;
    private String pendingCursor = "";

    private final ReentrantLock slotLock = new ReentrantLock();
    private final Condition slotAvailable = slotLock.newCondition();
    private int inFlight;

    private volatile boolean running;
    private ThreadPoolExecutor workerPool;
    private ScheduledExecutorService sweeper;
    private Thread loopThread;

    public AiDispatcher(AiQueueService queue,
                        AiTaskProcessor processor,
                        AiTaskRepository tasks,
                        AiCacheService cache,
                        NodePool nodePool,
                        AiProperties props,
                        StringRedisTemplate redis) {
        this.queue = queue;
        this.processor = processor;
        this.tasks = tasks;
        this.cache = cache;
        this.nodePool = nodePool;
        this.props = props;
        this.redis = redis;
    }

    /** Sức chứa worker hiệu lực tại thời điểm gọi, cập nhật động khi cấu hình node thay đổi. */
    int effectiveCapacity() {
        return Math.min(MAX_WORKER_CAPACITY, Math.max(MIN_WORKER_CAPACITY, nodePool.totalCapacity()));
    }

    @Override
    public synchronized void start() {
        if (running) {
            return;
        }
        AtomicInteger n = new AtomicInteger();
        ThreadPoolExecutor pool = new ThreadPoolExecutor(
                MAX_WORKER_CAPACITY,
                MAX_WORKER_CAPACITY,
                60L,
                TimeUnit.SECONDS,
                new LinkedBlockingQueue<>(MAX_WORKER_CAPACITY),
                r -> new Thread(r, "ai-worker-" + n.incrementAndGet()));
        pool.allowCoreThreadTimeOut(true);
        this.workerPool = pool;
        this.sweeper = Executors.newSingleThreadScheduledExecutor(
                r -> new Thread(r, "ai-sweeper"));
        this.running = true;

        this.loopThread = new Thread(this::runLoop, "ai-dispatcher");
        this.loopThread.start();

        long sweepSec = props.getOrchestrator().getSweeperInterval().toSeconds();
        this.sweeper.scheduleWithFixedDelay(this::sweepStuck, sweepSec, sweepSec, TimeUnit.SECONDS);
        log.info("AiDispatcher đã bật với sức chứa động hiện tại={} (tối đa={} worker song song)",
                effectiveCapacity(), MAX_WORKER_CAPACITY);
    }

    private boolean acquireWorkerSlot() throws InterruptedException {
        slotLock.lock();
        try {
            while (running && inFlight >= effectiveCapacity()) {
                slotAvailable.await(SLOT_RECHECK_MS, TimeUnit.MILLISECONDS);
            }
            if (!running) {
                return false;
            }
            inFlight++;
            return true;
        } finally {
            slotLock.unlock();
        }
    }

    private void releaseWorkerSlot() {
        slotLock.lock();
        try {
            inFlight = Math.max(0, inFlight - 1);
            slotAvailable.signalAll();
        } finally {
            slotLock.unlock();
        }
    }

    private void runLoop() {
        while (running) {
            try {
                if (!nodePool.hasEnabledNode()) {
                    Thread.sleep(1000);
                    continue;
                }
                if (!acquireWorkerSlot()) {
                    break;
                }
                boolean handedOff = false;
                try {
                    if (!running) {
                        break;
                    }
                    String taskId = queue.pop(props.getOrchestrator().getQueueBlock());
                    if (taskId == null) {
                        continue;
                    }
                    if (!running) {
                        queue.push(taskId);
                        break;
                    }
                    try {
                        workerPool.execute(() -> {
                            try {
                                processor.process(taskId);
                            } finally {
                                releaseWorkerSlot();
                            }
                        });
                        handedOff = true;
                    } catch (RejectedExecutionException rejected) {
                        queue.push(taskId);
                    }
                } finally {
                    if (!handedOff) {
                        releaseWorkerSlot();
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            } catch (Exception e) {
                log.warn("Lỗi ở vòng lặp AiDispatcher (sẽ chạy tiếp sau 2s): {}", e.getMessage());
                try {
                    Thread.sleep(2000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
    }

    void sweepStuck() {
        try {
            nodePool.heartbeat();
            long stuckSec = props.getOrchestrator().getStuckAfter().toSeconds();
            int maxAttempts = Math.min(5, Math.max(1, props.getOrchestrator().getMaxAttempts()));
            List<String> stuckIds = tasks.findStuckRunningIds(stuckSec);
            for (String id : stuckIds) {
                if (tasks.requeueExpired(id, stuckSec, maxAttempts, AiErrorCode.LLM_TIMEOUT.name(),
                        "Tác vụ kẹt ở running quá " + stuckSec + "s, quét trả lại hàng đợi") == 1) {
                    queue.push(id);
                    log.warn("Quét task kẹt {} và đẩy lại hàng đợi", id);
                } else if (tasks.failExpired(id, stuckSec, maxAttempts, AiErrorCode.MAX_ATTEMPTS.name(),
                        "Tác vụ kẹt sau khi hết " + maxAttempts + " lần thử") == 1) {
                    queue.publishDone(id, "failed");
                    log.warn("Quét task kẹt {} hết lượt thử -> failed", id);
                }
            }
        } catch (Exception e) {
            log.warn("Quét tác vụ kẹt lỗi: {}", e.getMessage());
        }
        try {
            expirePending();
        } catch (Exception e) {
            log.warn("Quét thời hạn tác vụ đang chờ lỗi: {}", e.getMessage());
        }
        try {
            recoverPending();
        } catch (Exception e) {
            log.warn("Đối soát tác vụ đang chờ lỗi: {}", e.getMessage());
        }
    }

    /** Fail old pending tasks even when no node is configured and the run loop is idle. */
    void expirePending() {
        long seconds = Math.max(1L, props.getOrchestrator().getMaxWait().toSeconds());
        for (String id : tasks.findExpiredPendingIds(seconds)) {
            AiTask snapshot = tasks.findById(id).orElse(null);
            // The UPDATE repeats status and deadline predicates to race safely with claim.
            if (snapshot != null && tasks.expirePending(id, seconds) == 1) {
                queue.publishDone(id, AiTaskStatus.FAILED.getValue());
            }
        }
    }

    /**
     * The DB is authoritative. A task can be lost after DB commit or between Redis pop and DB
     * claim. Re-enqueue old pending tasks, rate-limited across instances. Duplicate queue entries
     * cannot be claimed concurrently while a task stays running: process() uses an atomic
     * pending->running claim. Entries may accumulate during a long backlog; the TTL bounds the
     * recovery enqueue rate and recovers a crash after acquiring the marker but before push().
     */
    void recoverPending() {
        List<String> ids = tasks.findPendingForRecovery(pendingCursor);
        if (ids.isEmpty()) {
            pendingCursor = "";
            return;
        }
        long seconds = Math.max(120L, props.getOrchestrator().getSweeperInterval().toSeconds() * 2);
        for (String id : ids) {
            Boolean claimed = redis.opsForValue().setIfAbsent("ai:pending-recovery:" + id, "1", Duration.ofSeconds(seconds));
            if (claimed == null) throw new IllegalStateException("Redis returned no recovery marker result");
            if (claimed) queue.push(id);
        }
        pendingCursor = ids.get(ids.size() - 1);
    }

    @Override
    public synchronized void stop() {
        running = false;
        slotLock.lock();
        try {
            slotAvailable.signalAll();
        } finally {
            slotLock.unlock();
        }
        if (loopThread != null) {
            loopThread.interrupt();
        }
        if (sweeper != null) {
            sweeper.shutdownNow();
        }
        if (workerPool != null) {
            workerPool.shutdown();
            long waitSec = Math.max(10L, props.getLlm().getReadTimeout().toSeconds() + 5L);
            try {
                if (!workerPool.awaitTermination(waitSec, TimeUnit.SECONDS)) {
                    log.warn("Một số worker chưa xong sau {}s, tiến hành ngắt để trả task về hàng đợi", waitSec);
                    workerPool.shutdownNow();
                    workerPool.awaitTermination(5, TimeUnit.SECONDS);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                workerPool.shutdownNow();
            }
        }
        log.info("AiDispatcher đã tắt");
    }

    @Override
    public boolean isRunning() {
        return running;
    }
}
