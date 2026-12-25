package com.example.server_ai_worker.service.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;

import com.example.server_ai_worker.model.jpa.IssueType;
import com.example.server_ai_worker.util.IssueTypeTaxonomy;

class IssueTypeTaxonomyTest {

    @Test
    void canonicalCatalogMapsPresentationAndDisablesStyle() {
        List<IssueType> catalog = IssueTypeTaxonomy.canonicalCatalog(List.of(
                new IssueType("presentation", "legacy presentation", true, 20),
                new IssueType("grammar", "legacy grammar", true, 30),
                new IssueType("style", "legacy style", true, 40)));
        Map<String, IssueType> byCode = catalog.stream()
                .collect(Collectors.toMap(IssueType::getIssueType, Function.identity()));

        assertEquals(2, catalog.size());
        assertFalse(byCode.containsKey("presentation"));
        assertEquals("Ngữ pháp và diễn đạt", byCode.get("grammar").getLabelVi());
        assertTrue(byCode.get("grammar").getEvaluated());
        assertFalse(byCode.get("style").getEvaluated());
    }
}
