package com.example.be_web_qbank.repository.jpa.moodle;

import com.example.be_web_qbank.enums.moodle.ExchangeDirectionD;
import com.example.be_web_qbank.enums.moodle.ExchangeStatusD;
import com.example.be_web_qbank.model.jpa.moodle.MoodleExchange;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MoodleExchangeRepository extends JpaRepository<MoodleExchange, Long> {

    Page<MoodleExchange> findByDirectionOrderByCreatedAtDesc(ExchangeDirectionD direction, Pageable pageable);

    List<MoodleExchange> findTop10ByOrderByCreatedAtDesc();

    long countByStatus(ExchangeStatusD status);
}
