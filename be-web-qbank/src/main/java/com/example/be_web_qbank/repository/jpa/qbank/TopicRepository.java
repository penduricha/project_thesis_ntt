package com.example.be_web_qbank.repository.jpa.qbank;

import com.example.be_web_qbank.model.jpa.qbank.Topic;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface TopicRepository extends JpaRepository<Topic, Long> {

    List<Topic> findBySubjectIdOrderBySortOrderAscTopicNameAsc(Long subjectId);

    Optional<Topic> findBySubjectIdAndTopicId(Long subjectId, Long topicId);

    long countBySubjectId(Long subjectId);
}
