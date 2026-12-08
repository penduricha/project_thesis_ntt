package com.example.be_web_qbank.qbank;

import com.example.be_web_qbank.model.jpa.qbank.Question;
import com.example.be_web_qbank.service.qbank.QuestionSpecs;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.mockito.Mockito.*;

/** Specification construction only; actual pagination and SQL require a JPA integration test. */
class QuestionSpecsScopeTest {
    @SuppressWarnings("unchecked")
    @Test void emptyAssignmentsUseFalsePredicateNotUnrestrictedQuery() {
        Root<Question> root = mock(Root.class);
        CriteriaQuery<?> query = mock(CriteriaQuery.class);
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        Predicate deny = mock(Predicate.class);
        when(cb.disjunction()).thenReturn(deny);
        QuestionSpecs.filter(null, null, null, null, null, List.of()).toPredicate(root, query, cb);
        verify(cb).disjunction();
        verify(cb).and(deny);
        verifyNoInteractions(root);
    }

    @SuppressWarnings("unchecked")
    @Test void scopedListAddsInPredicateAndIntersectsRequestedSubject() {
        Root<Question> root = mock(Root.class);
        CriteriaQuery<?> query = mock(CriteriaQuery.class);
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        Path<Object> subject = mock(Path.class);
        Predicate allowed = mock(Predicate.class);
        Predicate requested = mock(Predicate.class);
        when(root.get("subjectId")).thenReturn(subject);
        when(subject.in(List.of(10L, 12L))).thenReturn(allowed);
        when(cb.equal(subject, 10L)).thenReturn(requested);
        QuestionSpecs.filter(10L, null, null, null, null, List.of(10L, 12L)).toPredicate(root, query, cb);
        verify(subject).in(List.of(10L, 12L));
        // Truyền mảng rõ ràng để Java gọi overload CriteriaBuilder.and(Predicate...) thay vì and(Expression, Expression).
        verify(cb).and(new Predicate[]{allowed, requested});
    }

    @SuppressWarnings("unchecked")
    @Test void keywordSearchEscapesLikeWildcardsWithBang() {
        org.junit.jupiter.api.Assertions.assertEquals("100!% c!_sharp!!", QuestionSpecs.escapeLike("100% c_sharp!"));

        Root<Question> root = mock(Root.class);
        CriteriaQuery<?> query = mock(CriteriaQuery.class);
        CriteriaBuilder cb = mock(CriteriaBuilder.class);
        Path<String> stem = mock(Path.class);
        Path<String> title = mock(Path.class);
        when(root.<String>get("stem")).thenReturn(stem);
        when(root.<String>get("title")).thenReturn(title);
        when(cb.lower(stem)).thenReturn(stem);
        when(cb.lower(title)).thenReturn(title);
        Predicate pStem = mock(Predicate.class);
        Predicate pTitle = mock(Predicate.class);
        when(cb.like(stem, "%50!%!_ok!!%", '!')).thenReturn(pStem);
        when(cb.like(title, "%50!%!_ok!!%", '!')).thenReturn(pTitle);

        QuestionSpecs.filter(null, null, null, null, "  50%_OK!  ").toPredicate(root, query, cb);
        verify(cb).like(stem, "%50!%!_ok!!%", '!');
        verify(cb).like(title, "%50!%!_ok!!%", '!');
    }
}
