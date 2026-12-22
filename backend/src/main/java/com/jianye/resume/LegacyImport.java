package com.jianye.resume;

import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class LegacyImport {
    private final JdbcClient jdbc;

    LegacyImport(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    int count(UUID workspace) {
        return jdbc.sql("SELECT COUNT(*) FROM legacy_resumes WHERE workspace_id = ? AND claimed_by IS NULL")
                .param(workspace.toString()).query(Integer.class).single();
    }

    @Transactional
    public int claim(UUID workspace, UUID owner) {
        int claimed = jdbc.sql("""
                UPDATE legacy_resumes SET claimed_by = ?
                WHERE workspace_id = ? AND claimed_by IS NULL
                """).params(owner.toString(), workspace.toString()).update();
        if (claimed == 0) return 0;
        try {
            return jdbc.sql("""
                    INSERT INTO resumes (owner_id, resume_id, revision, payload, saved_at)
                    SELECT claimed_by, resume_id, revision, payload, saved_at FROM legacy_resumes
                    WHERE workspace_id = ? AND claimed_by = ?
                    """).params(workspace.toString(), owner.toString()).update();
        } catch (DuplicateKeyException collision) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
