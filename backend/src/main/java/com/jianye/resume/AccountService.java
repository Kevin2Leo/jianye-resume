package com.jianye.resume;

import java.util.Locale;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class AccountService implements UserDetailsService {
    private final JdbcClient jdbc;
    private final PasswordEncoder encoder;

    AccountService(JdbcClient jdbc, PasswordEncoder encoder) {
        this.jdbc = jdbc;
        this.encoder = encoder;
    }

    private String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }

    void register(String email, String password) {
        try {
            jdbc.sql("INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)")
                    .params(UUID.randomUUID().toString(), normalize(email), encoder.encode(password))
                    .update();
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    @Override
    public Account loadUserByUsername(String email) {
        return jdbc.sql("SELECT id, email, password_hash FROM accounts WHERE email = ?")
                .param(normalize(email))
                .query((rs, n) -> new Account(UUID.fromString(rs.getString("id")),
                        rs.getString("email"), rs.getString("password_hash")))
                .optional().orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
    }
}
