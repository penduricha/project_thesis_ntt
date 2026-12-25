package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.example.server_ai_worker.config.AiProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class AiPromptFactoryTest {

    @TempDir
    Path tempDir;

    private AiPromptFactory factory(AiProperties props) {
        ObjectMapper mapper = new ObjectMapper();
        return new AiPromptFactory(props, mapper, new SubjectCatalogResolver(props));
    }

    private ObjectNode question(ObjectMapper mapper) {
        ObjectNode question = mapper.createObjectNode();
        question.put("stem", "Một câu hỏi mẫu?");
        question.put("option_a", "A");
        question.put("option_b", "B");
        question.put("option_c", "C");
        question.put("option_d", "D");
        question.put("correct_label", "A");
        return question;
    }

    private ObjectNode devFileRoot(ObjectMapper mapper, int count) {
        ObjectNode root = mapper.createObjectNode();
        root.put("format_version", 1);
        root.put("requested_count", count);
        root.put("source_split", "DEV");
        root.put("manifest_sha256", "a".repeat(64));
        root.putArray("examples");
        return root;
    }

    @Test
    void kFiveUsesFiveExplicitDevExamplesAndPersistsOnlyTheirIdsAsProvenance() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        Path file = tempDir.resolve("dev-few-shots.json");
        List<ObjectNode> examples = new ArrayList<>();
        for (int i = 1; i <= 5; i++) {
            ObjectNode row = mapper.createObjectNode();
            row.put("item_id", "dev-" + i);
            row.put("source_group_id", "source-" + i);
            row.put("split", "DEV");
            ObjectNode input = row.putObject("input");
            input.put("stem", "DEV stem " + i);
            input.put("option_a", "A"); input.put("option_b", "B");
            input.put("option_c", "C"); input.put("option_d", "D");
            input.put("correct_label", "A");
            ObjectNode output = row.putObject("output");
            ObjectNode analysis = output.putObject("analysis");
            analysis.put("self_solve_reasoning", "Đáp án A.");
            analysis.put("predicted_answer", "A");
            analysis.put("matches_correct_label", true);
            output.put("has_issue", false);
            output.putNull("suggested_difficulty");
            output.putArray("suggestions");
            examples.add(row);
        }
        ObjectNode root = devFileRoot(mapper, 5);
        root.set("examples", mapper.valueToTree(examples));
        mapper.writeValue(file.toFile(), root);

        AiProperties props = new AiProperties();
        props.getLlm().setQuestionCheckMode("few");
        props.getLlm().setFewShotCount(5);
        props.getLlm().setFewShotSource("dev-file");
        props.getLlm().setFewShotExamplesFile(file.toString());
        ChatSpec spec = factory(props).buildQuestionCheck(question(mapper));

        assertEquals(5, spec.provenance().get("few_shot_count"));
        assertEquals(List.of("dev-1", "dev-2", "dev-3", "dev-4", "dev-5"),
                spec.provenance().get("few_shot_item_ids"));
        assertTrue(spec.systemPrompt().contains("DEV stem 5"));
        assertEquals("a".repeat(64), spec.provenance().get("few_shot_dev_manifest_sha256"));
        assertTrue(spec.provenance().containsKey("prompt_sha256"));
    }

    @Test
    void rejectsTestSplitAndDuplicateSourceGroupsInExperimentExamples() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        Path file = tempDir.resolve("invalid-dev-few-shots.json");
        ObjectNode row = mapper.createObjectNode();
        row.put("item_id", "test-1"); row.put("source_group_id", "source-1"); row.put("split", "TEST");
        row.set("input", question(mapper));
        ObjectNode output = row.putObject("output");
        output.putObject("analysis"); output.put("has_issue", false); output.putArray("suggestions");
        ObjectNode root = devFileRoot(mapper, 1);
        root.putArray("examples").add(row);
        mapper.writeValue(file.toFile(), root);

        AiProperties props = new AiProperties();
        props.getLlm().setQuestionCheckMode("few");
        props.getLlm().setFewShotCount(1);
        props.getLlm().setFewShotSource("dev-file");
        props.getLlm().setFewShotExamplesFile(file.toString());
        assertThrows(IllegalStateException.class,
                () -> factory(props).buildQuestionCheck(question(mapper)));
    }

    @Test
    void rejectsPreparedFileWhenItsKDoesNotMatchRuntimeConfiguration() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        Path file = tempDir.resolve("k-mismatch.json");
        mapper.writeValue(file.toFile(), devFileRoot(mapper, 5));

        AiProperties props = new AiProperties();
        props.getLlm().setQuestionCheckMode("few");
        props.getLlm().setFewShotCount(3);
        props.getLlm().setFewShotSource("dev-file");
        props.getLlm().setFewShotExamplesFile(file.toString());
        assertThrows(IllegalStateException.class,
                () -> factory(props).buildQuestionCheck(question(mapper)));
    }

    @Test
    void kFiveDoesNotSilentlyClampToThreeBuiltinExamples() {
        AiProperties props = new AiProperties();
        props.getLlm().setQuestionCheckMode("few");
        props.getLlm().setFewShotCount(5);
        props.getLlm().setFewShotSource("builtin");
        assertThrows(IllegalStateException.class,
                () -> factory(props).buildQuestionCheck(question(new ObjectMapper())));
    }

    @Test
    void zeroShotDoesNotLoadFewShotFile() {
        AiProperties props = new AiProperties();
        props.getLlm().setQuestionCheckMode("zero");
        props.getLlm().setFewShotSource("dev-file");
        props.getLlm().setFewShotExamplesFile("");
        ChatSpec spec = factory(props).buildQuestionCheck(question(new ObjectMapper()));
        assertEquals(0, spec.provenance().get("few_shot_count"));
        assertEquals("none", spec.provenance().get("few_shot_source"));
    }
}
