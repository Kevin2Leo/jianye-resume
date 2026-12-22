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
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 通过真实 HTTP 会话验证登录、简历归属、并发保存和旧版迁移。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:resume;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "jianye.cache-ttl=0s", "server.address=127.0.0.1"
})
class ResumeApiTest {

    @LocalServerPort
    private int port;

    /** 仅用于准备旧版测试数据和独立核验数据库结果，业务调用均走 HTTP。 */
    @Autowired
    private JdbcClient jdbc;

    private final JsonMapper mapper = JsonMapper.builder().build();
    private final String id = UUID.randomUUID().toString();
    private final String email = id + "@example.org";
    private final String password = UUID.randomUUID().toString();

    /**
     * 每个实例持有独立的会话 Cookie，模拟不同浏览器中的登录用户。
     *
     * @author Kevin2Leo
     * @since 2026-12-22
     */
    private class Browser implements AutoCloseable {
        private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        private final HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build();
        private final String root = "http://127.0.0.1:" + port + "/api";
        private String csrf;
        private String expected;

        HttpResponse<String> send(String path, String body) throws Exception {
            var request = HttpRequest.newBuilder(URI.create(root + path));
            if (expected != null) {
                request.header("X-Jianye-Account", expected);
            }
            if (body != null) {
                if (csrf != null) {
                    request.header("X-CSRF-TOKEN", csrf);
                }
                request.header("Content-Type", path.equals("/auth/login")
                        ? "application/x-www-form-urlencoded" : "application/json");
                var payload = HttpRequest.BodyPublishers.ofString(body);
                if (path.startsWith("/resumes/")) {
                    request.PUT(payload);
                } else {
                    request.POST(payload);
                }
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

        @Override
        public void close() {
            client.close();
        }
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
    @DisplayName("注册、登录、退出和跨站请求防护")
    void sessionCsrfAndLogout() throws Exception {
        try (var owner = new Browser()) {
            assertEquals(401, owner.send("/resumes", null).statusCode());
            var response = owner.send("/auth/session", null);
            assertTrue(response.headers().firstValue("set-cookie").orElseThrow().contains("HttpOnly"));
            assertEquals(403, owner.register(email, password));
            owner.session();
            assertEquals(400, owner.register(email, "short"));
            assertEquals(400, owner.register("bad-email", password));
            assertEquals(201, owner.register(email, password));
            assertEquals(409, owner.register(email.toUpperCase(Locale.ROOT), password));
            String hash = jdbc.sql("SELECT password_hash FROM accounts WHERE email = ?")
                    .param(email).query(String.class).single();
            assertNotEquals(password, hash);
            assertEquals(401, owner.login(email, "incorrect"));
            assertEquals(204, owner.login(email.toUpperCase(Locale.ROOT), password));
            assertEquals(403, owner.send("/resumes/" + id, change(0, false)).statusCode());
            String profile = owner.session();
            assertTrue(profile.contains(email));
            assertFalse(profile.contains(hash));
            assertEquals(204, owner.send("/auth/logout", "").statusCode());
            assertEquals(401, owner.send("/resumes", null).statusCode());
            assertFalse(owner.session().contains(email));
        }
    }

    @Test
    @DisplayName("重复请求不会额外递增版本，旧版本不能覆盖新内容")
    void retriesConflictsAndRestores() throws Exception {
        try (var owner = new Browser()) {
            owner.signUp(email);
            String path = "/resumes/" + id;
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            assertEquals(409, owner.send(path, change(0, true)).statusCode());
            assertEquals(200, owner.send(path, change(1, true)).statusCode());
            assertEquals("{\"revision\":2}", owner.send(path, change(1, true)).body());
            assertTrue(owner.send(path, null).body().contains("\"trash\":true"));
            assertEquals(409, owner.send(path, change(1, false)).statusCode());
            assertEquals(200, owner.send(path, change(2, false)).statusCode());
            var index = mapper.readTree(owner.send("/resumes", null).body());
            assertEquals(mapper.readTree("[{\"id\":\"" + id + "\",\"revision\":3}]"), index);
            assertTrue(owner.send(path, null).body().contains("\"trash\":false"));
        }
    }

    @Test
    @DisplayName("知道其他用户的简历标识也不能读取或修改简历")
    void accountsAreIsolatedEvenWhenIdsAreKnown() throws Exception {
        try (var owner = new Browser(); var other = new Browser(); var returning = new Browser()) {
            owner.signUp(email);
            other.signUp("second-" + email);
            String path = "/resumes/" + id;
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            assertEquals("[]", other.send("/resumes", null).body());
            assertEquals(404, other.send(path, null).statusCode());
            assertEquals(404, other.send(path, change(1, true)).statusCode());
            assertEquals(404, other.send(path, change(0, true)).statusCode());
            assertEquals(200, owner.send(path, change(1, true)).statusCode());
            assertEquals(404, other.send(path, change(2, false)).statusCode());
            other.expected = mapper.readTree(owner.session()).get("user").get("id").asString();
            assertEquals(403, other.send("/resumes", null).statusCode());
            assertEquals(403, other.send(path, change(2, false)).statusCode());
            returning.session();
            assertEquals(204, returning.login(email, password));
            assertTrue(returning.send(path, null).body().contains("\"trash\":true"));
        }
    }

    @Test
    @DisplayName("旧工作区只能由一个账号主动领取")
    void anonymousImportIsExplicitAndCanOnlyBeClaimedOnce() throws Exception {
        String workspace = UUID.randomUUID().toString();
        insertLegacyResume(workspace, id);
        try (var owner = new Browser(); var other = new Browser()) {
            owner.legacyCookie(workspace);
            other.legacyCookie(workspace);
            assertEquals(401, owner.send("/resumes", null).statusCode());
            owner.signUp(email);
            assertEquals("[]", owner.send("/resumes", null).body());
            assertTrue(owner.session().contains("\"legacyCount\":1"));
            assertEquals("{\"count\":1}", owner.send("/auth/legacy", "").body());
            assertEquals(200, owner.send("/resumes/" + id, null).statusCode());
            other.signUp("new-" + email);
            assertEquals("{\"count\":0}", other.send("/auth/legacy", "").body());
            assertEquals("[]", other.send("/resumes", null).body());
        }
    }

    @Test
    @DisplayName("拒绝非法模板、外部照片及不匹配的简历标识")
    void rejectsInvalidPayloads() throws Exception {
        try (var owner = new Browser()) {
            owner.signUp(email);
            String path = "/resumes/" + id;
            assertEquals(400, owner.send(path, change(0, false).replace("wave", "unknown")).statusCode());
            String externalPhoto = change(0, false).replace("\"photo\":\"\"", "\"photo\":\"https://example.org\"");
            assertEquals(400, owner.send(path, externalPhoto).statusCode());
            assertEquals(400, owner.send("/resumes/" + UUID.randomUUID(), change(0, false)).statusCode());
        }
    }

    @Test
    @DisplayName("迁移遇到主键冲突时，领取标记和已复制的记录全部回滚")
    void legacyCollisionRollsBackAllClaims() throws Exception {
        String workspace = UUID.randomUUID().toString();
        insertLegacyResume(workspace, UUID.randomUUID().toString());
        insertLegacyResume(workspace, id);
        try (var owner = new Browser(); var claimant = new Browser()) {
            owner.signUp(email);
            assertEquals(200, owner.send("/resumes/" + id, change(0, true)).statusCode());
            claimant.legacyCookie(workspace);
            claimant.signUp("claim-" + email);

            assertEquals(409, claimant.send("/auth/legacy", "").statusCode());
            assertEquals(2, mapper.readTree(claimant.session()).get("legacyCount").asInt());
            assertEquals("[]", claimant.send("/resumes", null).body());
            assertTrue(mapper.readTree(owner.send("/resumes/" + id, null).body())
                    .get("document").get("trash").asBoolean());
        }
    }

    @Test
    @DisplayName("按 UTF-8 字节数限制正文大小，超限时不产生简历记录")
    void oversizedDocumentIsNotInserted() throws Exception {
        String text = "简".repeat(60_000);
        String items = IntStream.range(0, 12)
                .mapToObj(i -> """
                        {"id":"%s","title":"","role":"","period":"","text":"%s"}
                        """.formatted(UUID.randomUUID(), text))
                .collect(Collectors.joining(","));
        String section = """
                {"id":"%s","type":"work","name":"工作经历","items":[%s],"hidden":false}
                """.formatted(UUID.randomUUID(), items);
        String body = change(0, false).replace("\"sections\":[]", "\"sections\":[" + section + "]");
        try (var browser = new Browser()) {
            browser.signUp(email);
            assertEquals(413, browser.send("/resumes/" + id, body).statusCode());
            assertEquals("[]", browser.send("/resumes", null).body());
        }
    }

    /**
     * 模拟升级前匿名工作区中的一份简历。
     *
     * @param workspace 旧版工作区标识
     * @param resumeId 简历标识
     */
    private void insertLegacyResume(String workspace, String resumeId) {
        String payload = mapper.readTree(change(0, false).replace(id, resumeId)).get("document").toString();
        jdbc.sql("INSERT INTO legacy_resumes (workspace_id, resume_id, revision, payload) VALUES (?, ?, 1, ?)")
                .params(workspace, resumeId, payload).update();
    }
}
