package com.jianye.resume;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/resumes")
class ResumeController {
    record SaveRequest(@NotNull @Min(0) Long baseRevision, @NotNull @Valid ResumeDocument document) {}
    record Saved(long revision) {}
    private final ResumeService service;

    ResumeController(ResumeService service) {
        this.service = service;
    }

    @ModelAttribute
    void checkTab(@AuthenticationPrincipal Account account,
                  @RequestHeader(value = "X-Jianye-Account", required = false) UUID expected) {
        // A second browser tab can switch accounts while this editor is still open.
        // The header only vetoes a stale request. It never selects the owner.
        if (expected != null && !account.id().equals(expected)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    @GetMapping
    List<ResumeRepository.Index> list(@AuthenticationPrincipal Account account) {
        return service.list(account.id());
    }

    @GetMapping("/{id}")
    ResumeService.Snapshot get(@AuthenticationPrincipal Account account, @PathVariable UUID id) {
        return service.get(account.id(), id);
    }

    @PutMapping(value = "/{id}", consumes = "application/json")
    Saved save(@AuthenticationPrincipal Account account, @PathVariable UUID id,
               @RequestBody @Valid SaveRequest request) {
        if (!id.equals(request.document().id())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return new Saved(service.save(account.id(), request.baseRevision(), request.document()));
    }
}
