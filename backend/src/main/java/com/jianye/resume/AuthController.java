package com.jianye.resume;

import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
class AuthController {
    record Registration(@Email @NotBlank @Size(max = 254) String email,
                        @NotBlank @Size(min = 10, max = 128) String password) {}
    record Profile(UUID id, String email) {}
    record Session(Profile user, String csrfToken, int legacyCount) {}
    record Imported(int count) {}

    private final AccountService accounts;
    private final LegacyImport legacy;

    AuthController(AccountService accounts, LegacyImport legacy) {
        this.accounts = accounts;
        this.legacy = legacy;
    }

    @GetMapping("/session")
    Session session(@AuthenticationPrincipal Account account, CsrfToken csrf,
                    @CookieValue(name = "jianye_workspace", required = false) UUID workspace) {
        if (account == null) return new Session(null, csrf.getToken(), 0);
        return new Session(new Profile(account.id(), account.getUsername()), csrf.getToken(),
                workspace == null ? 0 : legacy.count(workspace));
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    void register(@RequestBody @Valid Registration registration) {
        accounts.register(registration.email(), registration.password());
    }

    @PostMapping("/legacy")
    Imported claim(@AuthenticationPrincipal Account account,
                   @CookieValue(name = "jianye_workspace") UUID workspace) {
        return new Imported(legacy.claim(workspace, account.id()));
    }
}
