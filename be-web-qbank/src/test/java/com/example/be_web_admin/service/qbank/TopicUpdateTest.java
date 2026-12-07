package com.example.be_web_admin.service.qbank;

import com.example.be_web_admin.dto.qbank.TopicUpdateRequest;
import com.example.be_web_admin.exception.qbank.QBankException;
import com.example.be_web_admin.model.jpa.qbank.Subject;
import com.example.be_web_admin.model.jpa.qbank.Topic;
import com.example.be_web_admin.repository.jpa.ai.IssueTypeRepository;
import com.example.be_web_admin.repository.jpa.qbank.SubjectRepository;
import com.example.be_web_admin.repository.jpa.qbank.TopicRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class TopicUpdateTest {
    private final SubjectRepository subjects = mock(SubjectRepository.class);
    private final TopicRepository topics = mock(TopicRepository.class);
    private final CatalogService service = new CatalogService(subjects, topics, mock(IssueTypeRepository.class), mock(UiStateStore.class), mock(EntityManager.class));
    private Topic topic(long id, String name) {
        Topic t = new Topic(); t.setTopicId(id); t.setSubjectId(7L); t.setTopicName(name); return t;
    }
    @Test void renamesWithStableIdsAndOriginalName() {
        Topic first = topic(10, "Chương 1"), second = topic(11, "Chương 2");
        when(subjects.findForQuestionCreate(7L)).thenReturn(Optional.of(new Subject()));
        when(topics.findBySubjectIdAndTopicId(7L, 10L)).thenReturn(Optional.of(first));
        when(topics.findBySubjectIdOrderBySortOrderAscTopicNameAsc(7L)).thenReturn(List.of(first, second));
        when(topics.saveAndFlush(any(Topic.class))).thenAnswer(call -> call.getArgument(0));
        var result = service.updateTopic(7L, 10L, new TopicUpdateRequest(" Chương mới ", "Chương 1"));
        assertEquals(10L, result.topicId()); assertEquals(7L, result.subjectId()); assertEquals("Chương mới", result.topicName());
        verify(topics).saveAndFlush(first);
    }
    @Test void refusesStaleDuplicateInvalidAndWrongSubject() {
        Topic first = topic(10, "Chương 1"), second = topic(11, "Chương 2");
        when(subjects.findForQuestionCreate(7L)).thenReturn(Optional.of(new Subject()));
        when(topics.findBySubjectIdAndTopicId(7L, 10L)).thenReturn(Optional.of(first));
        when(topics.findBySubjectIdOrderBySortOrderAscTopicNameAsc(7L)).thenReturn(List.of(first, second));
        assertThrows(QBankException.class, () -> service.updateTopic(7L, 10L, new TopicUpdateRequest("Tên", "cũ")));
        assertThrows(QBankException.class, () -> service.updateTopic(7L, 10L, new TopicUpdateRequest("chương 2", "Chương 1")));
        assertThrows(QBankException.class, () -> service.updateTopic(7L, 10L, new TopicUpdateRequest("<script>", "Chương 1")));
        assertThrows(QBankException.class, () -> service.updateTopic(7L, 99L, new TopicUpdateRequest("Tên", "cũ")));
        verify(topics, never()).saveAndFlush(any());
    }
}
