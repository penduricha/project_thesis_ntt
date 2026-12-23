package com.example.be_web_qbank.service.qbank;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import com.example.be_web_qbank.dto.qbank.IssueTypeView;
import com.example.be_web_qbank.model.jpa.ai.IssueType;
import com.example.be_web_qbank.repository.jpa.ai.IssueTypeRepository;
import com.example.be_web_qbank.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_qbank.repository.jpa.qbank.TopicRepository;

class IssueTypeTaxonomyTest {

    @Test
    void catalogCollapsesPresentationAndNeverScoresLegacyStyle() {
        IssueTypeRepository types = mock(IssueTypeRepository.class);
        when(types.findAllByOrderBySortOrderAsc()).thenReturn(List.of(
                issueType("spelling", "Lỗi chính tả", true, 10),
                issueType("presentation", "Trình bày / diễn đạt chưa rõ", true, 20),
                issueType("grammar", "Lỗi ngữ pháp", true, 30),
                issueType("style", "Văn phong", true, 40)));
        CatalogService service = new CatalogService(
                mock(SubjectRepository.class), mock(TopicRepository.class), types,
                mock(UiStateStore.class), mock(EntityManager.class));

        List<IssueTypeView> catalog = service.issueTypes();
        Map<String, IssueTypeView> byCode = catalog.stream()
                .collect(Collectors.toMap(IssueTypeView::issueType, Function.identity()));

        assertEquals(3, catalog.size());
        assertFalse(byCode.containsKey("presentation"));
        assertEquals("Ngữ pháp và diễn đạt", byCode.get("grammar").labelVi());
        assertTrue(byCode.get("grammar").evaluated());
        assertFalse(byCode.get("style").evaluated());
    }

    @Test
    void canonicalCodeNormalizesLegacyPresentationOnlyOnRead() {
        assertEquals("grammar", IssueTypeTaxonomy.canonicalCode(" Presentation "));
        assertEquals("style", IssueTypeTaxonomy.canonicalCode("STYLE"));
        assertEquals("Ngữ pháp và diễn đạt",
                IssueTypeTaxonomy.displayLabel("presentation", "legacy label"));
        assertEquals("legacy label", IssueTypeTaxonomy.displayLabel("style", "legacy label"));
        assertFalse(IssueTypeTaxonomy.isEvaluated("style", true));
    }

    private static IssueType issueType(String code, String label, boolean evaluated, int sortOrder) {
        IssueType type = new IssueType();
        type.setIssueType(code);
        type.setLabelVi(label);
        type.setIsEvaluated(evaluated);
        type.setSortOrder(sortOrder);
        return type;
    }
}
