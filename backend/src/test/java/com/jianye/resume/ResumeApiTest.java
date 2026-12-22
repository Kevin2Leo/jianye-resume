package com.jianye.resume;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Locale;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:resume;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "jianye.cache-ttl=0s", "server.address=127.0.0.1"
})
class ResumeApiTest {
    @LocalServerPort int port;
    @Autowired JdbcClient jdbc;
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final String id = UUID.randomUUID().toString();
    private final String email = id + "@example.org";
    private final String password = UUID.randomUUID().toString();

    private class Browser implements AutoCloseable {
        final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        final HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build();
        final String root = "http://127.0.0.1:" + port + "/api";
        String csrf;
        String expected;

        HttpResponse<String> send(String path, String body) throws Exception {
            var request = HttpRequest.newBuilder(URI.create(root + path));
            if (expected != null) request.header("X-Jianye-Account", expected);
            if (body != null) {
                if (csrf != null) request.header("X-CSRF-TOKEN", csrf);
                request.header("Content-Type", path.equals("/auth/login")
                        ? "application/x-www-form-urlencoded" : "application/json");
                var payload = HttpRequest.BodyPublishers.ofString(body);
                if (path.startsWith("/resumes/")) request.PUT(payload);
                else request.POST(payload);
            }
            return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        }

        String session() throws Exception {
            var response = send("/auth/session", null);
            assertEquals(200, response.statusCode());
            var session = mapper.readTree(response.body());
            csrf = session.get("csrfToken").asString();
            return response.body();
        }

        int register(String address, String secret) throws Exception {
            return send("/auth/register", """
                    {"email":"%s","password":"%s"}
                    """.formatted(address, secret)).statusCode();
        }

        int login(String address, String secret) throws Exception {
            return send("/auth/login", "email=" + address + "&password=" + secret).statusCode();
        }

        void signUp(String address) throws Exception {
            session();
            assertEquals(201, register(address, password));
            assertEquals(204, login(address, password));
            assertTrue(session().contains(address));
        }

        void legacyCookie(String workspace) {
            var cookie = new HttpCookie("jianye_workspace", workspace);
            cookie.setPath("/api");
            cookie.setVersion(0);
            cookies.getCookieStore().add(URI.create(root), cookie);
        }

        @Override public void close() { client.close(); }
    }

    private String change(long rev, boolean trash) {
        return """
                {"baseRevision":%d,"document":{"id":"%s","title":"开发工程师","updated":123,"note":"",
                  "basic":{"name":"示例","phone":"","email":"","role":"","city":"","experience":"","photo":""},
                  "sections":[],"trash":%s,
                  "style":{"theme":"wave","color":"#106454","font":0,"size":15,"gap":26,"line":1.8,"margin":44}}}
                """.formatted(rev, id, trash);
    }

    @Test
    void sessionCsrfAndLogout() throws Exception {
        try (var a = new Browser()) {
            assertEquals(401, a.send("/resumes", null).statusCode());
            var response = a.send("/auth/session", null);
            assertTrue(response.headers().firstValue("set-cookie").orElseThrow().contains("HttpOnly"));
            assertEquals(403, a.register(email, password));
            a.session();
            assertEquals(400, a.register(email, "short"));
            assertEquals(400, a.register("bad-email", password));
            assertEquals(201, a.register(email, password));
            assertEquals(409, a.register(email.toUpperCase(Locale.ROOT), password));
            String hash = jdbc.sql("SELECT password_hash FROM accounts WHERE email = ?")
                    .param(email).query(String.class).single();
            assertNotEquals(password, hash);
            assertEquals(401, a.login(email, "incorrect"));
            assertEquals(204, a.login(email.toUpperCase(Locale.ROOT), password));
            assertEquals(403, a.send("/resumes/" + id, change(0,false)).statusCode());
            String profile = a.session();
            assertTrue(profile.contains(email));
            assertFalse(profile.contains(hash));
            assertEquals(204, a.send("/auth/logout", "").statusCode());
            assertEquals(401, a.send("/resumes", null).statusCode());
            assertFalse(a.session().contains(email));
        }
    }

    @Test
    void retriesConflictsAndRestores() throws Exception {
        try (var a = new Browser()) {
            a.signUp(email);
            String path = "/resumes/" + id;
            assertEquals(200, a.send(path, change(0,false)).statusCode());
            assertEquals(200, a.send(path, change(0,false)).statusCode());
            assertEquals(409, a.send(path, change(0,true)).statusCode());
            assertEquals(200, a.send(path, change(1,true)).statusCode());
            assertTrue(a.send(path, null).body().contains("\"trash\":true"));
            assertEquals(409, a.send(path, change(1,false)).statusCode());
            assertEquals(200, a.send(path, change(2,false)).statusCode());
            assertTrue(a.send("/resumes", null).body().contains("\"revision\":3"));
            assertTrue(a.send(path, null).body().contains("\"trash\":false"));
        }
    }

    @Test
    void accountsAreIsolatedEvenWhenIdsAreKnown() throws Exception {
        try (var a = new Browser(); var b = new Browser(); var returning = new Browser()) {
            a.signUp(email);
            b.signUp("second-" + email);
            String path = "/resumes/" + id;
            assertEquals(200, a.send(path, change(0,false)).statusCode());
            assertEquals("[]", b.send("/resumes", null).body());
            assertEquals(404, b.send(path, null).statusCode());
            assertEquals(404, b.send(path, change(1,true)).statusCode());
            assertEquals(404, b.send(path, change(0,true)).statusCode());
            assertEquals(200, a.send(path, change(1,true)).statusCode());
            assertEquals(404, b.send(path, change(2,false)).statusCode());
            b.expected = mapper.readTree(a.session()).get("user").get("id").asString();
            assertEquals(403, b.send("/resumes", null).statusCode());
            assertEquals(403, b.send(path, change(2,false)).statusCode());
            returning.session();
            assertEquals(204, returning.login(email, password));
            assertTrue(returning.send(path, null).body().contains("\"trash\":true"));
        }
    }

    @Test
    void anonymousImportIsExplicitAndCanOnlyBeClaimedOnce() throws Exception {
        String workspace = UUID.randomUUID().toString();
        jdbc.sql("INSERT INTO legacy_resumes(workspace_id,resume_id,revision,payload) VALUES(?,?,1,?)")
                .params(workspace, id, mapper.readTree(change(0,false)).get("document").toString()).update();
        try (var a = new Browser(); var b = new Browser()) {
            a.legacyCookie(workspace);
            b.legacyCookie(workspace);
            assertEquals(401, a.send("/resumes", null).statusCode());
            a.signUp(email);
            assertEquals("[]", a.send("/resumes", null).body());
            assertTrue(a.session().contains("\"legacyCount\":1"));
            assertEquals("{\"count\":1}", a.send("/auth/legacy", "").body());
            assertEquals(200, a.send("/resumes/" + id, null).statusCode());
            b.signUp("new-" + email);
            assertEquals("{\"count\":0}", b.send("/auth/legacy", "").body());
            assertEquals("[]", b.send("/resumes", null).body());
        }
    }

    @Test
    void rejectsInvalidPayloads() throws Exception {
        try (var a = new Browser()) {
            a.signUp(email);
            String path = "/resumes/" + id;
            assertEquals(400, a.send(path, change(0,false).replace("wave", "unknown")).statusCode());
            assertEquals(400, a.send(path, change(0,false).replace("\"photo\":\"\"", "\"photo\":\"https://example.org\"")).statusCode());
            assertEquals(400, a.send("/resumes/" + UUID.randomUUID(), change(0,false)).statusCode());
        }
    }
}
