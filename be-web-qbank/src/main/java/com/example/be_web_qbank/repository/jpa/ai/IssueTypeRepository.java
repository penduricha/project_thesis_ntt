package com.example.be_web_qbank.repository.jpa.ai;

import com.example.be_web_qbank.model.jpa.ai.IssueType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface IssueTypeRepository extends JpaRepository<IssueType, String> {

    List<IssueType> findAllByOrderBySortOrderAsc();

    /** Chỉ các loại lỗi này mới được tính P/R/F1 ở Chương 4. */
    List<IssueType> findByIsEvaluatedTrueOrderBySortOrderAsc();
}
