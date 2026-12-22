package com.jianye.resume;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
class ResumeService {
    record Snapshot(long revision, ResumeDocument document) {}

    private final ResumeRepository repository;
    private final ResumeCache cache;
    private final ObjectMapper mapper;

    ResumeService(ResumeRepository repository, ResumeCache cache, ObjectMapper mapper) {
        this.repository = repository;
        this.cache = cache;
        this.mapper = mapper;
    }

    List<ResumeRepository.Index> list(UUID workspace) {
        return repository.list(workspace);
    }

    Snapshot get(UUID workspace, UUID id) {
        for (int attempt = 0; attempt < 3; attempt++) {
            long revision = repository.revision(workspace, id)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
            var result = cache.read(workspace, id, revision, () -> repository.payload(workspace, id, revision));
            if (result.isPresent()) {
                return new Snapshot(revision, mapper.readValue(result.get(), ResumeDocument.class));
            }
        }
        throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    long save(UUID workspace, long baseRevision, ResumeDocument doc) {
        String payload = mapper.writeValueAsString(doc);
        if (payload.getBytes(StandardCharsets.UTF_8).length > 2_000_000) {
            throw new ResponseStatusException(HttpStatus.valueOf(413));
        }
        if (baseRevision == 0) {
            try {
                repository.insert(workspace, doc.id(), payload);
                return 1;
            } catch (DuplicateKeyException ignored) {
                // A client can retry a save after losing the response.
            }
        } else if (repository.update(workspace, doc.id(), baseRevision, payload)) {
            return baseRevision + 1;
        }
        Snapshot current = get(workspace, doc.id());
        if (current.document().equals(doc)) return current.revision();
        throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
