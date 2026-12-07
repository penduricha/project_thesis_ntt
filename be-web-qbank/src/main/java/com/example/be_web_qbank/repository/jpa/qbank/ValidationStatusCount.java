package com.example.be_web_qbank.repository.jpa.qbank;

import com.example.be_web_qbank.enums.qbank.ValidationStatusD;

/** Projection cho biểu đồ tròn "trạng thái kiểm định" ở màn Dashboard. */
public interface ValidationStatusCount {

    ValidationStatusD getStatus();

    long getTotal();
}
