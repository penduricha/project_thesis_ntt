package com.example.be_web_qbank.repository.jpa;

import com.example.be_web_qbank.model.jpa.AuthAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AuthAuditLogRepository extends JpaRepository<AuthAuditLog,Long> {
}
