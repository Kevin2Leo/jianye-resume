package com.jianye.resume;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:resume;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "jianye.cache-ttl=0s", "server.address=127.0.0.1"
})
class ResumeApiTest {
    @LocalServerPort int port;
    private final String id = UUID.randomUUID().toString();

    private HttpClient client() {
        return HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
    }

    private HttpResponse<String> call(HttpClient client, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/resumes" + path));
        if (body != null) request.header("Content-Type", "application/json").PUT(HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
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
    void retriesConflictsAndRestores() throws Exception {
        try (var client = client()) {
            var list = call(client, "", null);
            assertEquals("[]", list.body());
            assertTrue(list.headers().firstValue("set-cookie").orElseThrow().contains("HttpOnly"));
            assertEquals(200, call(client, "/" + id, change(0,false)).statusCode());
            assertEquals(200, call(client, "/" + id, change(0,false)).statusCode());
            assertEquals(409, call(client, "/" + id, change(0,true)).statusCode());
            assertEquals(200, call(client, "/" + id, change(1,true)).statusCode());
            assertTrue(call(client, "/" + id, null).body().contains("\"trash\":true"));
            assertEquals(409, call(client, "/" + id, change(1,false)).statusCode());
            assertEquals(200, call(client, "/" + id, change(2,false)).statusCode());
            assertTrue(call(client, "", null).body().contains("\"revision\":3"));
            assertTrue(call(client, "/" + id, null).body().contains("\"trash\":false"));
        }
    }

    @Test
    void workspacesAreIsolated() throws Exception {
        try (var a = client(); var b = client()) {
            call(a, "", null);
            assertEquals(200, call(a, "/" + id, change(0,false)).statusCode());
            assertEquals("[]", call(b, "", null).body());
            assertEquals(404, call(b, "/" + id, null).statusCode());
            assertEquals(404, call(b, "/" + id, change(1,true)).statusCode());
        }
    }

    @Test
    void rejectsInvalidPayloads() throws Exception {
        try (var c = client()) {
            call(c, "", null);
            assertEquals(400, call(c, "/" + id, change(0,false).replace("wave", "unknown")).statusCode());
            assertEquals(400, call(c, "/" + id, change(0,false).replace("\"photo\":\"\"", "\"photo\":\"https://example.org\"")).statusCode());
            assertEquals(400, call(c, "/" + UUID.randomUUID(), change(0,false)).statusCode());
        }
    }
}
