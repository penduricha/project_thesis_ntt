package com.example.be_web_qbank.service.qbank;

import com.example.be_web_qbank.dto.qbank.ImportQuestionsRequest;
import com.example.be_web_qbank.dto.qbank.ImportQuestionsResult;
import com.example.be_web_qbank.dto.qbank.QuestionDetail;
import com.example.be_web_qbank.exception.qbank.QBankException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Nhận nội dung file đã chuẩn hóa từ Vue. Mỗi câu dùng đúng transaction create hiện có,
 * vì vậy revision, phân quyền endpoint, ràng buộc môn/chương và xử lý trùng đều như tạo thủ công.
 * Không có transaction bao quanh cả vòng lặp: khi lỗi, các câu đã commit được báo chính xác.
 */
@Slf4j
@Service
public class QuestionImportService {
    private static final long MAX_CHARACTERS = 2L * 1024 * 1024;
    // Cooperative budget: no new transaction starts after this point. It cannot
    // forcibly interrupt an in-flight JDBC operation or undo earlier commits.
    static final long START_BUDGET_NANOS = TimeUnit.SECONDS.toNanos(15);
    private final QuestionService questions;
    private final LongSupplier nanoTime;

    @Autowired
    public QuestionImportService(QuestionService questions) {
        this(questions, System::nanoTime);
    }

    QuestionImportService(QuestionService questions, LongSupplier nanoTime) {
        this.questions = questions;
        this.nanoTime = nanoTime;
    }

    public ImportQuestionsResult importQuestions(ImportQuestionsRequest request, Long adminId) {
        long started = nanoTime.getAsLong();
        // @Valid chạy tại controller; các kiểm tra liên bản ghi phải hoàn tất trước khi ghi.
        long length = 0;
        Set<String> titles = new HashSet<>();
        for (ImportQuestionsRequest.Row row : request.questions()) {
            for (String value : new String[]{row.title(), row.stem(), row.optionA(), row.optionB(),
                    row.optionC(), row.optionD(), row.correctLabel(), row.generalFeedback()}) {
                if (value != null) length += value.length();
            }
            if (length > MAX_CHARACTERS) {
                throw QBankException.badRequest("IMPORT_TOO_LARGE", "Dữ liệu nhập vượt giới hạn cho phép.");
            }
            if (row.title() != null && !row.title().isBlank()) {
                String normalized = row.title().trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
                if (!titles.add(normalized)) {
                    throw QBankException.badRequest("IMPORT_DUPLICATE_TITLE", "Tiêu đề câu hỏi bị trùng trong file.");
                }
            }
        }
        List<QuestionDetail> saved = new ArrayList<>();
        for (ImportQuestionsRequest.Row row : request.questions()) {
            if (nanoTime.getAsLong() - started >= START_BUDGET_NANOS) {
                // The rows in saved have already committed. Never retry them automatically.
                return new ImportQuestionsResult(saved.size(), saved.size() + 1, false,
                        408, "IMPORT_TIME_BUDGET", saved);
            }
            try {
                // QuestionService là Spring proxy: mỗi create tự commit/rollback trước khi trả về.
                saved.add(questions.create(row.toCreate(request.subjectId(), request.topicId(), request.difficulty()), adminId));
            } catch (QBankException e) {
                return new ImportQuestionsResult(saved.size(), saved.size() + 1, false,
                        e.getStatus().value(), e.getCode(), saved);
            } catch (RuntimeException e) {
                // Không khẳng định rollback sau lỗi kết nối/commit; không tự gửi lại.
                log.error("Question import failed at row {} after {} confirmed commits", saved.size() + 1, saved.size(), e);
                return new ImportQuestionsResult(saved.size(), saved.size() + 1, true, null, null, saved);
            }
        }
        return new ImportQuestionsResult(saved.size(), null, false, null, null, saved);
    }
}
