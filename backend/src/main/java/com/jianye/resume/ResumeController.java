package com.jianye.resume;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/resumes")
class ResumeController {
    static final String COOKIE = "jianye_workspace";
    record SaveRequest(@NotNull @Min(0) Long baseRevision, @NotNull @Valid ResumeDocument document) {}
    record Saved(long revision) {}
    private final ResumeService service;

    ResumeController(ResumeService service) {
        this.service = service;
    }

    @ModelAttribute
    void noStore(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    List<ResumeRepository.Index> list(@CookieValue(name = COOKIE, required = false) UUID workspace,
                                      HttpServletRequest request, HttpServletResponse response) {
        if (workspace == null) workspace = UUID.randomUUID();
        var cookie = ResponseCookie.from(COOKIE, workspace.toString())
                .httpOnly(true).secure(request.isSecure()).sameSite("Strict")
                .path("/api").maxAge(Duration.ofDays(365)).build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return service.list(workspace);
    }

    @GetMapping("/{id}")
    ResumeService.Snapshot get(@CookieValue(COOKIE) UUID workspace, @PathVariable UUID id) {
        return service.get(workspace, id);
    }

    @PutMapping(value = "/{id}", consumes = "application/json")
    Saved save(@CookieValue(COOKIE) UUID workspace, @PathVariable UUID id,
               @RequestBody @Valid SaveRequest request) {
        if (!id.equals(request.document().id())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return new Saved(service.save(workspace, request.baseRevision(), request.document()));
    }
}
