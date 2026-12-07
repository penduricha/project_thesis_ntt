package com.example.be_web_admin.model.jpa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;

/**
 * Schema mapping for the JDBC-owned enrollment fence. No entity is written by JPA.
 * With the project's development ddl-auto=update this lets Hibernate create the
 * table after ntt_admins on a new database. Production must use an approved,
 * versioned migration and ddl-auto=validate instead of relying on schema update.
 */
@Entity
@Table(name = "ntt_totp_enrollment_fences")
@IdClass(EnrollmentFence.Key.class)
public class EnrollmentFence {
    @Id
    @Column(name = "admin_id", nullable = false)
    private Long adminId;

    @Id
    @Column(name = "generation", nullable = false, length = 36,
            columnDefinition = "CHAR(36) CHARACTER SET ascii COLLATE ascii_bin")
    private String generation;

    @Column(name = "state", nullable = false, length = 12,
            columnDefinition = "VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin")
    private String state;

    @Column(name = "credential_id")
    private Long credentialId;

    @Column(name = "created_at", nullable = false, columnDefinition = "DATETIME(6)")
    private Instant createdAt;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "admin_id", referencedColumnName = "admin_id", insertable = false,
            updatable = false, foreignKey = @ForeignKey(name = "fk_totp_enrollment_fence_admin"))
    private Admin admin;

    protected EnrollmentFence() { }

    public static class Key implements Serializable {
        private Long adminId;
        private String generation;

        public Key() { }
        public Key(Long adminId, String generation) {
            this.adminId = adminId;
            this.generation = generation;
        }
        @Override public boolean equals(Object other) {
            if (this == other) return true;
            if (!(other instanceof Key key)) return false;
            return Objects.equals(adminId, key.adminId) && Objects.equals(generation, key.generation);
        }
        @Override public int hashCode() { return Objects.hash(adminId, generation); }
    }
}
