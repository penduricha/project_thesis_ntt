package com.example.be_web_qbank.repository.jpa.eval;

import com.example.be_web_qbank.enums.eval.EvalStageD;
import com.example.be_web_qbank.model.jpa.eval.EvalLabel;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface EvalLabelRepository extends JpaRepository<EvalLabel, Long> {

    List<EvalLabel> findByItemIdOrderByStageAsc(Long itemId);

    List<EvalLabel> findByItemIdAndStage(Long itemId, EvalStageD stage);

    List<EvalLabel> findByItemIdAndStageAndAnnotatorCode(Long itemId, EvalStageD stage, String annotatorCode);

    long countByItemIdAndStage(Long itemId, EvalStageD stage);
}
