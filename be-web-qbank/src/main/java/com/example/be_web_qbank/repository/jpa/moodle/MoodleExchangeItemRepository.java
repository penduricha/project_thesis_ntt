package com.example.be_web_qbank.repository.jpa.moodle;

import com.example.be_web_qbank.enums.moodle.ExchangeItemStatusD;
import com.example.be_web_qbank.model.jpa.moodle.MoodleExchangeItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MoodleExchangeItemRepository extends JpaRepository<MoodleExchangeItem, Long> {

    List<MoodleExchangeItem> findByExchangeIdOrderBySeqNoAsc(Long exchangeId);

    long countByExchangeIdAndItemStatus(Long exchangeId, ExchangeItemStatusD status);
}
