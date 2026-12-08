package com.example.be_web_qbank.repository.jpa.moodle;

import com.example.be_web_qbank.model.jpa.moodle.MoodleProfile;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MoodleProfileRepository extends JpaRepository<MoodleProfile, Long> {

    List<MoodleProfile> findAllByOrderByProfileNameAsc();

    Optional<MoodleProfile> findFirstByIsDefaultTrue();

    boolean existsByProfileName(String profileName);
}
