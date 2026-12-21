package com.example.be_web_qbank.chat.repository;

import com.example.be_web_qbank.model.jpa.Admin;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/**
 * Read only the two fields needed by chat. Avoids loading Admin.course eagerly and keeps
 * directory, membership creation, and message rendering limited to activated accounts.
 */
public interface ChatAdminRepository extends Repository<Admin, Long> {

    interface AdminLite {
        Long getAdminId();

        String getAdminName();
    }

    @Query("select a.adminId as adminId, a.adminName as adminName from Admin a "
            + "where a.adminId in :ids and a.accountStatus = com.example.be_web_qbank.enums.AccountStatus.ACTIVE")
    List<AdminLite> findLiteByIds(@Param("ids") Collection<Long> ids);

    @Query("select count(a) from Admin a where a.adminId in :ids "
            + "and a.accountStatus = com.example.be_web_qbank.enums.AccountStatus.ACTIVE")
    long countByIds(@Param("ids") Collection<Long> ids);

    @Query("select count(a) from Admin a where a.adminId = :id "
            + "and a.accountStatus = com.example.be_web_qbank.enums.AccountStatus.ACTIVE")
    long countById(@Param("id") Long id);

    /**
     * Search by contained name or ID prefix, excluding self. Patterns are lower-cased and
     * escaped by the service with '!' (MariaDB treats backslash as a string escape).
     */
    @Query("select a.adminId as adminId, a.adminName as adminName from Admin a "
            + "where a.adminId <> :me "
            + "and a.accountStatus = com.example.be_web_qbank.enums.AccountStatus.ACTIVE "
            + "and (lower(a.adminName) like :namePattern escape '!' "
            + "or cast(a.adminId as string) like :idPattern escape '!') "
            + "order by a.adminName asc, a.adminId asc")
    List<AdminLite> search(@Param("me") Long me,
                           @Param("namePattern") String namePattern,
                           @Param("idPattern") String idPattern,
                           Pageable pageable);
}
