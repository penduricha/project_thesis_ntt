package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.example.server_ai_worker.config.AiProperties;
import com.example.server_ai_worker.enums.SuggestionTargetField;
import com.example.server_ai_worker.model.jpa.AiSuggestion;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

/**
 * Regression tests for difficulty assignment after merging deterministic preflight and LLM suggestions,
 * plus deduplication when both sources report the same issue.
 */
class AiResultParserDifficultyTest {

    private ObjectMapper om;
    private AiResultParser parser;

    @BeforeEach
    void setUp() {
        om = new ObjectMapper();
        AiProperties props = new AiProperties();
        props.getLlm().setSuggestDifficulty(true);
        parser = new AiResultParser(props, om, new RulePreflightChecker(), new SubjectCatalogResolver(props));
    }

    /** Đầu vào HỢP LỆ hoàn toàn: tiền kiểm không tìm được lỗi nào. */
    private ObjectNode cleanInput() {
        ObjectNode input = om.createObjectNode();
        input.put("stem", "Khóa chính trong bảng dùng để làm gì?");
        input.put("option_a", "Định danh duy nhất mỗi bản ghi");
        input.put("option_b", "Lưu mật khẩu người dùng");
        input.put("option_c", "Tạo chỉ mục toàn văn");
        input.put("option_d", "Xóa toàn bộ bảng");
        input.put("correct_label", "A");
        return input;
    }

    /** ChatResult(content, rawBody, modelName, modelDigest, runtimeVersion, evalCount,
     *             evalDurationNs, promptEvalCount, totalDurationNs, doneReason, wallMs). */
    private static ChatResult chatResult(String content) {
        return new ChatResult(content, content, "qwen", "digest", "0.1", 0, 0L, 0, 0L, "stop", 0L);
    }

    private static String chat(String suggestionsJson, String difficulty) {
        return """
                {
                  "analysis": {
                    "self_solve_reasoning": "Xét từng phương án.",
                    "predicted_answer": "A",
                    "matches_correct_label": true
                  },
                  "has_issue": true,
                  "suggested_difficulty": %s,
                  "suggestions": [%s]
                }
                """.formatted(difficulty, suggestionsJson);
    }

    private static String suggestion(String issue, String field, String original, String proposed, String why) {
        return """
                {
                  "issue_type": "%s",
                  "severity": "low",
                  "target_field": "%s",
                  "original_text": "%s",
                  "proposed_text": "%s",
                  "explanation": "%s"
                }
                """.formatted(issue, field, original, proposed, why);
    }

    @Test
    void suggestedDifficultyLandsOnExactlyOneSuggestion() {
        String json = chat(
                suggestion("spelling", "stem", "làm gì", "để làm gì", "Dùng từ cho rõ nghĩa.") + ","
                        + suggestion("grammar", "option_d", "Xóa toàn bộ bảng", "Xoá toàn bộ bảng", "Thống nhất chính tả."),
                "4");

        CheckOutcome out = parser.parseQuestionCheck("T1", cleanInput(), chatResult(json));

        List<AiSuggestion> list = out.suggestions();
        assertTrue(list.size() >= 2, "cần ít nhất 2 đề xuất để phép thử có nghĩa");
        long withDifficulty = list.stream().filter(s -> s.getSuggestedDifficulty() != null).count();
        assertEquals(1, withDifficulty,
                "gợi ý độ khó phải gắn vào đúng MỘT đề xuất sau khi gộp mọi nguồn");
        assertEquals(4, list.get(0).getSuggestedDifficulty());
    }

    @Test
    void modelFindingsPrecedePreflightAndReceiveDifficultyBeforeHeuristicWarnings() {
        ObjectNode input = cleanInput();
        input.put("option_b", ""); // Production preflight also adds an option_b/logic suggestion.
        String llmJson = chat(
                suggestion("grammar", "option_a", "Định danh duy nhất mỗi bản ghi",
                        "Định danh duy nhất cho mỗi bản ghi", "Diễn đạt gọn hơn."),
                "3");

        CheckOutcome out = parser.parseQuestionCheck("T1-preflight", input, chatResult(llmJson));
        assertTrue(out.suggestions().size() >= 2);
        assertEquals(SuggestionTargetField.OPTION_A, out.suggestions().get(0).getTargetField(),
                "model finding must not be displaced by deterministic heuristic warnings");
        assertEquals(3, out.suggestions().get(0).getSuggestedDifficulty());
        assertTrue(out.suggestions().stream().anyMatch(s -> s.getTargetField() == SuggestionTargetField.OPTION_B));
        assertEquals(1, out.suggestions().stream()
                .filter(s -> s.getSuggestedDifficulty() != null).count());
    }

    @Test
    void disablingPreflightLeavesOnlyModelFindingsForThesisEvaluation() {
        AiProperties evalProps = new AiProperties();
        evalProps.getLlm().setRulePreflight(false);
        AiResultParser modelOnlyParser = new AiResultParser(
                evalProps, om, new RulePreflightChecker(), new SubjectCatalogResolver(evalProps));
        ObjectNode input = cleanInput();
        input.put("option_b", "");
        String llmJson = chat(
                suggestion("grammar", "option_a", "Định danh duy nhất mỗi bản ghi",
                        "Định danh duy nhất cho mỗi bản ghi", "Diễn đạt gọn hơn."),
                "null");

        CheckOutcome out = modelOnlyParser.parseQuestionCheck("E2-model-only", input, chatResult(llmJson));

        assertEquals(1, out.suggestions().size());
        assertEquals(SuggestionTargetField.OPTION_A, out.suggestions().get(0).getTargetField());
        assertEquals("grammar", out.suggestions().get(0).getIssueType());
    }

    @Test
    void heuristicWarningsCannotConsumeTheEightSlotsBeforeModelFindings() {
        ObjectNode input = om.createObjectNode();
        input.put("stem", "Prompt alpha beta gamma delta epsilon zeta eta theta.");
        input.put("option_a", "Alpha choice");
        input.put("option_b", "");
        input.put("option_c", "Gamma choice");
        input.put("option_d", "Delta choice");
        input.put("correct_label", "A");

        ObjectNode payload = om.createObjectNode();
        ObjectNode analysis = payload.putObject("analysis");
        analysis.put("self_solve_reasoning", "Xét nội dung.");
        analysis.put("predicted_answer", "A");
        analysis.put("matches_correct_label", true);
        payload.put("has_issue", true);
        payload.putNull("suggested_difficulty");
        var suggestions = payload.putArray("suggestions");
        for (String word : List.of("alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta")) {
            ObjectNode finding = suggestions.addObject();
            finding.put("issue_type", "grammar");
            finding.put("severity", "medium");
            finding.put("target_field", "stem");
            finding.put("original_text", word);
            finding.put("proposed_text", word + " revised");
            finding.put("explanation", "Model finding for " + word + ".");
        }

        CheckOutcome out = parser.parseQuestionCheck("hybrid-cap", input, chatResult(payload.toString()));

        assertEquals(8, out.suggestions().size());
        assertTrue(out.suggestions().stream().allMatch(s -> s.getTargetField() == SuggestionTargetField.STEM));
    }

    @Test
    void preflightFindingWinsOverLlmDuplicate() {
        // option_b để trống: RulePreflightChecker CHẮC CHẮN bắt được. LLM cũng báo cùng lỗi đó.
        ObjectNode input = cleanInput();
        input.put("option_b", "");

        String llmJson = chat(
                suggestion("logic", "option_b", "", "", "Phương án B đang bị trống."),
                "null");

        CheckOutcome out = parser.parseQuestionCheck("T2", input, chatResult(llmJson));

        List<AiSuggestion> onOptionB = out.suggestions().stream()
                .filter(s -> s.getTargetField() == SuggestionTargetField.OPTION_B
                        && "logic".equals(s.getIssueType()))
                .toList();
        assertEquals(1, onOptionB.size(),
                "cùng một lỗi (option_b, logic) không được hiện hai dòng cho người duyệt");
        assertNotNull(onOptionB.get(0).getExplanation());
    }
}
