package com.example.be_web_qbank.model.jpa;

import com.example.be_web_qbank.enums.AccountStatus;
import com.example.be_web_qbank.enums.Role;
import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.io.Serial;
import java.io.Serializable;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;

@Entity
@Setter
@Getter
//@ToString
@NoArgsConstructor
@AllArgsConstructor
@Table(name = "ntt_admins",
        indexes = {
        @Index(name = "ix_admin_role_status", columnList = "role, account_status")
        })
public class Admin implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    // adminId là định danh đăng nhập (thay email), do ứng dụng cấp nên không dùng IDENTITY.
    // PK đã tự có index + unique.
    @Id
    @Column(unique = true, columnDefinition = "bigint", name = "admin_id")
    //@GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long adminId;

    // Chỉ cho ghi vào, không trả hash ra JSON.
    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    @Column(length = 100, name = "password")
    private String password;

    @Column(length = 100, name = "admin_name")
    private String adminName;

    @Column(length = 255, name = "address")
    private String address;

    // Số CCCD/CMND: mỗi người một số nên phải duy nhất.
    @Column(length = 12, name = "id_card", unique = true)
    private String idCard;

    @Enumerated(EnumType.STRING)
    @Column(length = 12, name = "role", nullable = false)
    // Nguyên tắc tối thiểu quyền (least privilege): tài khoản mới mặc định LECTURER,
    // chỉ nâng lên ADMIN khi gán tường minh.
    private Role role = Role.LECTURER;

    @Column(name = "gender")
    private Boolean gender;

    @Column(columnDefinition = "date", name = "date_of_birth_admin")
    @JsonFormat(shape = JsonFormat.Shape.STRING, pattern = "yyyy-MM-dd")
    private LocalDate dateOfBirthAdmin;

    // ===== Field mới phục vụ 2FA / quản lý phiên =====

    // Đã bật TOTP (đã ghép thiết bị và xác nhận mã đầu tiên) hay chưa.
    @Column(name = "totp_enabled")
    private Boolean totpEnabled = false;

    // PENDING (mới tạo, chưa kích hoạt) -> ACTIVE -> LOCKED / DISABLED.
    // Mặc định ACTIVE vì dự án CHƯA có luồng tự đăng ký: admin chỉ được tạo bởi
    // DataInitializer hoặc bởi DBA qua SQL. Khi nào thêm luồng self-registration thì
    // đổi mặc định về PENDING và viết bước kích hoạt (OTP) trước khi mở login.
    @Enumerated(EnumType.STRING)
    @Column(length = 20, name = "account_status")
    private AccountStatus accountStatus = AccountStatus.ACTIVE;

    /**
     * Allow-list: chỉ tài khoản ACTIVE được cấp/duy trì phiên.
     *
     * <p>Trước đây là deny-list ({@code != LOCKED && != DISABLED}) nên PENDING và {@code null}
     * đều login được — fail-open. Mọi chỗ dùng phương thức này đều là cổng xác thực
     * (JwtAuthenticationFilter, AuthSessionStore.isActive, ChatJwtFilter, RecoveryCodeStore,
     * SubjectScope, AdminTokenServiceImpl), nên chỉ cần siết ở đây là bịt hết.</p>
     *
     * <p>Chạy {@code db/migration/V12__account_status_activation.sql} TRƯỚC khi khởi động bản này,
     * nếu không các dòng đang mang giá trị 'PENDING' trong {@code ntt_admins} sẽ bị khoá.</p>
     */
    public boolean isLoginAllowed() {
        return accountStatus == AccountStatus.ACTIVE;
    }

    @Column(columnDefinition = "datetime(6)", name = "password_changed_at")
    private Instant passwordChangedAt;

    @Column(columnDefinition = "datetime(6)", name = "last_login_at")
    private Instant lastLoginAt;

    @CreationTimestamp
    @Column(columnDefinition = "datetime(6)", name = "created_at", updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(columnDefinition = "datetime(6)", name = "updated_at")
    private Instant updatedAt;

    @ManyToOne
    @JoinColumn(name = "course_id", foreignKey = @ForeignKey(name = "fk_course_admin"))
    @JsonIgnore
    private Course course;

    @Override
    public boolean equals(Object o) {
        if (!(o instanceof Admin admin)) return false;
        return Objects.equals(adminId, admin.adminId);
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(adminId);
    }
}
