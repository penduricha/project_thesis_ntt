package com.example.server_ai_worker.demo;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Disposable H2 verifies real JPA persistence/idempotence; not MariaDB or an LLM run. */
@DataJpaTest(properties = {
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:adversarial;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@Import({DemoQuestionSeeder.class, AdversarialSeederJpaTest.JsonConfig.class})
class AdversarialSeederJpaTest {
    @TestConfiguration
    static class JsonConfig {
        @Bean ObjectMapper objectMapper() { return new ObjectMapper(); }
    }
    @Autowired DemoQuestionSeeder seeder;
    @Autowired DemoQuestionRepository questions;

    @Test void appendsTwiceWithoutChangingExistingQuestion() {
        long before = questions.count(); // Boot runner may have seeded the original set.
        int first = seeder.addAdversarial();
        questions.flush();
        assertEquals(2000, first);
        assertEquals(before + 2000, questions.count());
        assertEquals(2000, questions.countByExtIdStartingWith("ADV"));
        var firstQuestion = questions.findByExtId("ADV0001").orElseThrow();
        assertNull(firstQuestion.getExplanation());
        String originalStem = firstQuestion.getStem();
        assertEquals(0, seeder.addAdversarial());
        questions.flush();
        assertEquals(before + 2000, questions.count());
        assertEquals(originalStem, questions.findByExtId("ADV0001").orElseThrow().getStem());
    }
}
