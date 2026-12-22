package com.jianye.resume;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class ResumeRepository {
    record Index(UUID id, long revision) {}

    private final JdbcClient jdbc;

    ResumeRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    List<Index> list(UUID owner) {
        return jdbc.sql("SELECT resume_id, revision FROM resumes WHERE owner_id = ? ORDER BY saved_at DESC")
                .param(owner.toString())
                .query((rs, n) -> new Index(UUID.fromString(rs.getString(1)), rs.getLong(2))).list();
    }

    Optional<Long> revision(UUID owner, UUID id) {
        return jdbc.sql("SELECT revision FROM resumes WHERE owner_id = ? AND resume_id = ?")
                .params(owner.toString(), id.toString()).query(Long.class).optional();
    }

    Optional<String> payload(UUID owner, UUID id, long revision) {
        return jdbc.sql("SELECT payload FROM resumes WHERE owner_id = ? AND resume_id = ? AND revision = ?")
                .params(owner.toString(), id.toString(), revision).query(String.class).optional();
    }

    void insert(UUID owner, UUID id, String payload) {
        jdbc.sql("INSERT INTO resumes (owner_id, resume_id, revision, payload) VALUES (?, ?, 1, ?)")
                .params(owner.toString(), id.toString(), payload).update();
    }

    boolean update(UUID owner, UUID id, long revision, String payload) {
        return jdbc.sql("""
                UPDATE resumes SET payload = ?, revision = revision + 1, saved_at = CURRENT_TIMESTAMP(3)
                WHERE owner_id = ? AND resume_id = ? AND revision = ?
                """).params(payload, owner.toString(), id.toString(), revision).update() == 1;
    }
}
