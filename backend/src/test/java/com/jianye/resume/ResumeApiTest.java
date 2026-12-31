package com.jianye.resume;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import javax.imageio.ImageIO;

import com.jianye.resume.cache.LocalSmsInbox;
import com.jianye.resume.dto.CancelAccountDTO;
import com.jianye.resume.security.LoginSuccessHandler;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountCancellationService;
import com.jianye.resume.service.LoginRecordService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.web.authentication.preauth.PreAuthenticatedAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 通过真实 HTTP 会话验证登录、简历归属、并发保存和旧版迁移。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@ActiveProfiles("local")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.datasource.url=jdbc:h2:mem:resume;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password=123456",
        "jianye.cache-ttl=0s", "server.address=127.0.0.1"
})
class ResumeApiTest {

    /** 为每个测试分配不同的模拟手机号，不依赖外部短信服务。 */
    private static final AtomicLong PHONE_SEQUENCE = new AtomicLong(139_0000_0000L);

    /** 仅用于独立内存库中的测试账号。 */
    private static final String TEST_PASSWORD = "123456";
    private static final String REGISTRATION_CODE = "023456";

    @LocalServerPort
    private int port;

    /** 仅用于准备旧版测试数据和独立核验数据库结果，业务调用均走 HTTP。 */
    @Autowired
    private JdbcClient jdbc;

    /** HTTP 测试只模拟外部 Redis 收件箱，不写入开发者的本机实例。 */
    @MockitoBean
    private LocalSmsInbox inbox;

    @Autowired
    private AccountCancellationService cancellationService;

    @Autowired
    private LoginRecordService loginRecordService;

    @Autowired
    private LoginSuccessHandler loginSuccessHandler;

    @Autowired
    private SessionRegistry sessions;

    private final JsonMapper mapper = JsonMapper.builder().build();
    private final String id = UUID.randomUUID().toString();
    private final String phone = Long.toString(PHONE_SEQUENCE.incrementAndGet());

    @BeforeEach
    void enableLocalSms() {
        when(inbox.isEnabled()).thenReturn(true);
    }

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
        private String userAgent;

        HttpResponse<String> send(String path, String body) throws Exception {
            var request = HttpRequest.newBuilder(URI.create(root + path));
            if (userAgent != null) {
                request.header("User-Agent", userAgent);
                request.header("X-Forwarded-For", "192.0.2.123");
            }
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
                if (path.startsWith("/resumes/") || path.equals("/account/profile")
                        || path.equals("/account/password") || path.equals("/account/phone")) {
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

        int register(String number, String secret) throws Exception {
            // 为其他业务场景准备账号时，仅在当前号码上模拟一次成功核销。
            when(inbox.consumeRegistration(number.strip(), REGISTRATION_CODE)).thenReturn(true, false);
            return register(number, secret, REGISTRATION_CODE);
        }

        HttpResponse<String> requestRegistrationCode(String number) throws Exception {
            return send("/auth/register/code", "{\"phone\":\"" + number + "\"}");
        }

        int register(String number, String secret, String code) throws Exception {
            return send("/auth/register", """
                    {"phone":"%s","password":"%s","code":"%s"}
                    """.formatted(number, secret, code)).statusCode();
        }

        int login(String number, String secret) throws Exception {
            return send("/auth/login", "phone=" + number + "&password=" + secret).statusCode();
        }

        HttpResponse<String> requestLoginCode(String number) throws Exception {
            return send("/auth/login/code", "{\"phone\":\"" + number + "\"}");
        }

        int loginByCode(String number, String code) throws Exception {
            return send("/auth/login/sms", """
                    {"phone":"%s","code":"%s"}
                    """.formatted(number, code)).statusCode();
        }

        String sessionId() {
            return cookies.getCookieStore().getCookies().stream()
                    .filter(cookie -> "JIANYE_SESSION".equals(cookie.getName()))
                    .findFirst().orElseThrow().getValue();
        }

        HttpResponse<String> requestPhoneCode(String next, String target) throws Exception {
            return send("/account/phone/code", """
                    {"newPhone":"%s","target":"%s"}
                    """.formatted(next, target));
        }

        int changePhone(String next, String oldCode, String newCode) throws Exception {
            return send("/account/phone", """
                    {"newPhone":"%s","oldCode":"%s","newCode":"%s"}
                    """.formatted(next, oldCode, newCode)).statusCode();
        }

        HttpResponse<String> requestCancellationCode() throws Exception {
            return send("/account/cancel/code", "");
        }

        int cancelAccount(String code, boolean confirmed) throws Exception {
            return send("/account/cancel", """
                    {"code":"%s","confirmed":%s}
                    """.formatted(code, confirmed)).statusCode();
        }

        int changePassword(String current, String next, String confirm) throws Exception {
            String body = """
                    {"currentPassword":"%s","newPassword":"%s","confirmPassword":"%s"}
                    """.formatted(current, next, confirm);
            return send("/account/password", body).statusCode();
        }

        HttpResponse<String> requestCode(String number) throws Exception {
            return send("/auth/password-reset/code", "{\"phone\":\"" + number + "\"}");
        }

        int resetPassword(String number, String code, String next, String confirm) throws Exception {
            String body = """
                    {"phone":"%s","code":"%s","newPassword":"%s","confirmPassword":"%s"}
                    """.formatted(number, code, next, confirm);
            return send("/auth/password-reset", body).statusCode();
        }

        void signUp(String number) throws Exception {
            session();
            assertEquals(201, register(number, TEST_PASSWORD));
            assertEquals(204, login(number, TEST_PASSWORD));
            var user = mapper.readTree(session()).get("user");
            assertEquals(number, user.get("phone").asString());
            expected = user.get("id").asString();
        }

        void loginOnAnotherDevice(String number) throws Exception {
            session();
            assertEquals(204, login(number, TEST_PASSWORD));
            expected = mapper.readTree(session()).get("user").get("id").asString();
        }

        String currentDeviceId() throws Exception {
            var devices = mapper.readTree(send("/account/devices", null).body());
            assertTrue(devices.get(0).get("current").asBoolean());
            return devices.get(0).get("deviceId").asString();
        }

        int logoutDevice(String deviceId) throws Exception {
            return send("/account/devices/" + deviceId + "/logout", "").statusCode();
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
            assertEquals(403, owner.register(phone, TEST_PASSWORD));
            assertEquals(6, mapper.readTree(owner.session()).get("passwordMinLength").asInt());
            assertEquals(400, owner.register(phone, "12345"));
            assertEquals(400, owner.register(phone, "      "));
            assertEquals(400, owner.register("12900000000", TEST_PASSWORD));
            assertEquals(201, owner.register(phone, TEST_PASSWORD));
            assertEquals(409, owner.register(" " + phone + " ", TEST_PASSWORD));
            String hash = jdbc.sql("SELECT password_hash FROM accounts WHERE phone = ?")
                    .param(phone).query(String.class).single();
            assertNotEquals(TEST_PASSWORD, hash);
            assertEquals(401, owner.login(phone, "654321"));
            assertEquals(204, owner.login(phone, TEST_PASSWORD));
            assertEquals(403, owner.send("/resumes/" + id, change(0, false)).statusCode());
            String profile = owner.session();
            assertTrue(profile.contains(phone));
            assertFalse(profile.contains("\"email\""));
            assertFalse(profile.contains(hash));
            assertEquals(204, owner.send("/auth/logout", "").statusCode());
            assertEquals(401, owner.send("/resumes", null).statusCode());
            assertFalse(owner.session().contains(phone));
        }
    }

    @Test
    @DisplayName("注册验证码仅允许匿名会话申请，已注册的号码不再投递")
    void registrationCodeRequiresAnonymousSessionAndCsrf() throws Exception {
        try (var browser = new Browser()) {
            assertEquals(403, browser.requestRegistrationCode(phone).statusCode());
            browser.session();
            assertEquals(400, browser.requestRegistrationCode("invalid").statusCode());
            var response = browser.requestRegistrationCode(" " + phone + " ");
            assertEquals(204, response.statusCode());
            assertTrue(response.body().isEmpty());
            verify(inbox).sendRegistration(eq(phone), anyString(), eq(true));
            assertEquals(201, browser.register(phone, TEST_PASSWORD));
            assertEquals(204, browser.requestRegistrationCode(phone).statusCode());
            verify(inbox).sendRegistration(eq(phone), anyString(), eq(false));
            assertEquals(204, browser.login(phone, TEST_PASSWORD));
            browser.session();
            assertEquals(403, browser.requestRegistrationCode(phone).statusCode());
            assertEquals(403, browser.register(phone, TEST_PASSWORD, REGISTRATION_CODE));
        }
    }

    @Test
    @DisplayName("注册前必须核销本手机号的六位验证码，密码格式错误不消耗验证码")
    void registrationRequiresMatchingCode() throws Exception {
        String other = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        try (var browser = new Browser()) {
            browser.session();
            String missingCode = """
                    {"phone":"%s","password":"%s"}
                    """.formatted(phone, TEST_PASSWORD);
            assertEquals(400, browser.send("/auth/register", missingCode).statusCode());
            assertEquals(400, browser.register(phone, TEST_PASSWORD, "23456"));
            assertEquals(400, browser.register(phone, TEST_PASSWORD, "a23456"));
            assertEquals(422, browser.register(phone, TEST_PASSWORD, "111111"));
            when(inbox.consumeRegistration(phone, REGISTRATION_CODE)).thenReturn(true, false);
            assertEquals(422, browser.register(other, TEST_PASSWORD, REGISTRATION_CODE));
            assertEquals(400, browser.register(phone, "short", REGISTRATION_CODE));
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM accounts WHERE phone IN (?, ?)")
                    .params(phone, other).query(Integer.class).single());
            assertEquals(201, browser.register(phone, TEST_PASSWORD, REGISTRATION_CODE));
            verify(inbox).consumeRegistration(phone, REGISTRATION_CODE);
            assertEquals(204, browser.login(phone, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("未开启本地模拟短信时，不能直接提交验证码注册")
    void disabledSmsBlocksRegistration() throws Exception {
        when(inbox.isEnabled()).thenReturn(false);
        try (var browser = new Browser()) {
            assertFalse(mapper.readTree(browser.session()).get("localSmsEnabled").asBoolean());
            assertEquals(503, browser.register(phone, TEST_PASSWORD, REGISTRATION_CODE));
        }
    }

    @Test
    @DisplayName("验证码登录需匿名会话和防跨站令牌，未知号码不投递短信也不创建账号")
    void smsLoginRequiresRegisteredPhoneAndCsrf() throws Exception {
        try (var browser = new Browser()) {
            assertEquals(403, browser.requestLoginCode(phone).statusCode());
            assertEquals(403, browser.loginByCode(phone, "012345"));
            browser.session();
            assertEquals(400, browser.requestLoginCode("invalid").statusCode());
            assertEquals(400, browser.loginByCode("invalid", "012345"));
            assertEquals(400, browser.loginByCode(phone, "12345"));
            assertEquals(400, browser.loginByCode(phone, "12345A"));
            assertEquals(400, browser.send("/auth/login/sms", "{\"phone\":\"" + phone + "\"}").statusCode());
            var result = browser.requestLoginCode(phone);
            assertEquals(204, result.statusCode());
            assertTrue(result.body().isEmpty());
            verify(inbox).sendLogin(eq(phone), anyString(), eq(""));
            assertEquals(422, browser.loginByCode(phone, "012345"));
            assertEquals(401, browser.send("/resumes", null).statusCode());
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM accounts WHERE phone = ?")
                    .param(phone).query(Integer.class).single());
            browser.signUp(phone);
            assertEquals(403, browser.requestLoginCode(phone).statusCode());
            assertEquals(403, browser.loginByCode(phone, "012345"));
        }
    }

    @Test
    @DisplayName("密码和验证码会话均展示在本人设备中，当前设备优先，退出后仍保留登录记录")
    void onlineDevicesFollowSessionsRatherThanHistory() throws Exception {
        String path = "/account/devices";
        try (var owner = new Browser(); var mobile = new Browser()) {
            owner.userAgent = "Windows NT 10.0 Chrome/139.0";
            owner.signUp(phone);
            String desktopId = owner.currentDeviceId();
            mobile.session();
            mobile.userAgent = "iPhone Version/17.0 Mobile/15E148 Safari/604.1";
            when(inbox.consumeLogin(eq(phone), anyString(), eq("012345"))).thenReturn(true);
            assertEquals(204, mobile.loginByCode(phone, "012345"));
            mobile.session();
            mobile.expected = owner.expected;
            String mobileId = mobile.currentDeviceId();
            assertNotEquals(desktopId, mobileId);
            var response = owner.send(path, null);
            assertEquals(200, response.statusCode());
            assertFalse(response.body().contains(owner.sessionId()));
            assertFalse(response.body().contains(mobile.sessionId()));
            assertFalse(response.body().contains(phone));
            var devices = mapper.readTree(response.body());
            assertEquals(2, devices.size());
            assertEquals(desktopId, devices.get(0).get("deviceId").asString());
            assertEquals("Windows · Chrome", devices.get(0).get("device").asString());
            var target = devices.get(1);
            assertEquals(mobileId, target.get("deviceId").asString());
            assertFalse(target.get("current").asBoolean());
            assertEquals("iOS · Safari", target.get("device").asString());
            assertEquals("127.0.0.1", target.get("ip").asString());
            assertEquals("本机", target.get("ipLocation").asString());
            var records = mapper.readTree(owner.send("/account/login-records", null).body());
            assertEquals(records.get(0).get("loginTime"), target.get("loginTime"));
            assertTrue(target.get("lastActiveTime").asLong() >= target.get("loginTime").asLong());
            assertEquals(204, owner.logoutDevice(mobileId));
            assertEquals(1, mapper.readTree(owner.send(path, null).body()).size());
            assertEquals(401, mobile.send("/resumes", null).statusCode());
            assertEquals(404, owner.logoutDevice(mobileId));
            assertEquals(200, owner.send("/resumes", null).statusCode());
            assertEquals(records, mapper.readTree(owner.send("/account/login-records", null).body()));
        }
    }

    @Test
    @DisplayName("相同设备信息的会话可分别退出，一键退出保留当前会话且不影响别人的账号")
    void deviceLogoutIsScopedToActiveSessions() throws Exception {
        String path = "/account/devices";
        try (var owner = new Browser(); var second = new Browser(); var third = new Browser();
             var other = new Browser()) {
            owner.signUp(phone);
            second.loginOnAnotherDevice(phone);
            third.loginOnAnotherDevice(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            String current = owner.currentDeviceId();
            String selected = second.currentDeviceId();
            assertEquals(3, mapper.readTree(owner.send(path, null).body()).size());
            assertEquals(204, owner.logoutDevice(selected));
            assertEquals(401, second.send(path, null).statusCode());
            assertEquals(200, third.send(path, null).statusCode());
            second.loginOnAnotherDevice(phone);
            assertNotEquals(selected, second.currentDeviceId());
            assertEquals(404, owner.logoutDevice(selected));
            assertEquals(204, owner.send(path + "/logout-others", "").statusCode());
            assertEquals(1, mapper.readTree(owner.send(path, null).body()).size());
            assertEquals(401, second.send("/auth/session", null).statusCode());
            assertEquals(401, third.send(path, null).statusCode());
            assertEquals(200, other.send(path, null).statusCode());
            assertEquals(current, owner.currentDeviceId());
            assertEquals(204, owner.send(path + "/logout-others", "").statusCode());
        }
    }

    @Test
    @DisplayName("设备管理拒绝匿名、跨账号、当前设备和缺少防跨站请求令牌的操作")
    void deviceManagementRequiresOwnerAndCsrf() throws Exception {
        String path = "/account/devices";
        try (var owner = new Browser(); var other = new Browser(); var second = new Browser()) {
            owner.session();
            assertEquals(401, owner.send(path, null).statusCode());
            assertEquals(401, owner.logoutDevice(UUID.randomUUID().toString()));
            assertEquals(401, owner.send(path + "/logout-others", "").statusCode());
            owner.signUp(phone);
            second.loginOnAnotherDevice(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            String selected = second.currentDeviceId();
            String account = owner.expected;
            assertEquals(400, owner.logoutDevice(owner.currentDeviceId()));
            assertEquals(400, owner.logoutDevice("invalid"));
            assertEquals(404, owner.logoutDevice(other.currentDeviceId()));
            assertEquals(404, other.logoutDevice(selected));
            owner.expected = other.expected;
            assertEquals(403, owner.send(path, null).statusCode());
            assertEquals(403, owner.logoutDevice(selected));
            assertEquals(403, owner.send(path + "/logout-others", "").statusCode());
            owner.expected = account;
            owner.csrf = null;
            assertEquals(403, owner.logoutDevice(selected));
            assertEquals(403, owner.send(path + "/logout-others", "").statusCode());
            assertEquals(200, second.send(path, null).statusCode());
            assertEquals(204, second.send("/auth/logout", "").statusCode());
            assertEquals(1, mapper.readTree(owner.send(path, null).body()).size());
        }
    }

    @Test
    @DisplayName("两种登录各生成一条记录，失败、刷新和查询均不重复记录，来源地址不采信客户端转发头")
    void recordsOnlySuccessfulLogins() throws Exception {
        String path = "/account/login-records";
        try (var owner = new Browser(); var mobile = new Browser()) {
            owner.userAgent = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0";
            long start = System.currentTimeMillis();
            owner.signUp(phone);
            owner.session();
            mobile.session();
            assertEquals(401, mobile.login(phone, "wrong-password"));
            assertEquals(422, mobile.loginByCode(phone, "111111"));
            var first = mapper.readTree(owner.send(path, null).body());
            assertEquals(1, first.size());
            assertEquals(4, first.get(0).size());
            assertEquals("127.0.0.1", first.get(0).get("ip").asString());
            assertEquals("本机", first.get(0).get("ipLocation").asString());
            assertEquals("Windows · Edge", first.get(0).get("device").asString());
            assertTrue(first.get(0).get("loginTime").asLong() >= start);
            mobile.userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Mobile/15E148 Safari/604.1";
            when(inbox.consumeLogin(eq(phone), anyString(), eq("012345"))).thenReturn(true);
            assertEquals(204, mobile.loginByCode(phone, "012345"));
            mobile.expected = owner.expected;
            var recent = mapper.readTree(mobile.send(path, null).body());
            assertEquals(2, recent.size());
            assertEquals("iOS · Safari", recent.get(0).get("device").asString());
            assertEquals(first.get(0), recent.get(1));
            assertTrue(recent.get(0).get("loginTime").asLong() >= recent.get(1).get("loginTime").asLong());
            assertEquals(recent, mapper.readTree(owner.send(path, null).body()));
        }
    }

    @Test
    @DisplayName("按各自的登录 IP 解析历史记录和在线设备，查询设备不替代原登录地址")
    void resolvesLocationsForPastAndActiveLogins() throws Exception {
        String sessionId = UUID.randomUUID().toString();
        try (var owner = new Browser()) {
            owner.signUp(phone);
            // 模拟已有的公网登录记录和另一个 IPv6 设备，实际查询来自本机。
            jdbc.sql("INSERT INTO login_records (account_id, login_time, ip, device) VALUES (?, ?, ?, ?)")
                    .params(owner.expected, 1L, "223.5.5.5", "Windows").update();
            var remote = new LoginUser(UUID.fromString(owner.expected), phone, "");
            var login = loginRecordService.confirmLogin(remote, "240e:3b7:3272:d8d0:db09:c067:8d59:539e", null);
            assertTrue(login.confirmed());
            assertEquals("浙江省 · 杭州市", login.alert().previousLocation());
            assertEquals(1L, login.alert().previousLoginTime());
            assertEquals("广东省 · 深圳市", login.alert().currentLocation());
            sessions.registerNewSession(sessionId, remote);

            var records = mapper.readTree(owner.send("/account/login-records", null).body());
            var devices = mapper.readTree(owner.send("/account/devices", null).body());
            assertEquals("广东省 · 深圳市", records.get(0).get("ipLocation").asString());
            assertEquals("浙江省 · 杭州市", records.get(1).get("ipLocation").asString());
            assertEquals("本机", records.get(2).get("ipLocation").asString());
            assertEquals("本机", devices.get(0).get("ipLocation").asString());
            assertEquals(records.get(0).get("ipLocation"), devices.get(1).get("ipLocation"));
            assertEquals(records.get(0).get("ip"), devices.get(1).get("ip"));
        } finally {
            sessions.removeSessionInformation(sessionId);
        }
    }

    @Test
    @DisplayName("仅向异地登录的请求返回两次省市和时间，同城更换 IP、刷新或其他账号登录无提醒")
    void alertsOnlyForDifferentKnownLoginCities() throws Exception {
        try (var owner = new Browser(); var other = new Browser()) {
            owner.signUp(phone);
            assertEquals(204, completeLogin(owner.expected, "113.92.157.29").getStatus());
            assertEquals(204, completeLogin(owner.expected, "240e:3b7:3272:d8d0:db09:c067:8d59:539e").getStatus());
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            var response = completeLogin(owner.expected, "223.5.5.5");
            assertEquals(200, response.getStatus());
            var alert = mapper.readTree(response.getContentAsByteArray());
            assertEquals(5, alert.size());
            assertEquals(owner.expected, alert.get("accountId").asString());
            assertEquals("广东省 · 深圳市", alert.get("previousLocation").asString());
            assertEquals("浙江省 · 杭州市", alert.get("currentLocation").asString());
            var records = loginRecordService.listRecent(UUID.fromString(owner.expected));
            assertEquals(records.get(0).loginTime(), alert.get("currentLoginTime").asLong());
            assertEquals(records.get(1).loginTime(), alert.get("previousLoginTime").asLong());
            assertFalse(owner.session().contains("previousLocation"));
            assertFalse(other.session().contains("previousLocation"));
            assertEquals(204, completeLogin(owner.expected, "223.5.5.5").getStatus());
        }
    }

    @Test
    @DisplayName("上次城市未知时不跳过该次登录，下一次可定位的登录重新建立比较基准")
    void skipsComparisonAcrossUnlocatableLogin() throws Exception {
        try (var owner = new Browser()) {
            owner.signUp(phone);
            assertEquals(204, completeLogin(owner.expected, "223.5.5.5").getStatus());
            assertEquals(204, completeLogin(owner.expected, "192.168.1.1").getStatus());
            assertEquals(204, completeLogin(owner.expected, "180.76.76.76").getStatus());
            var response = completeLogin(owner.expected, "113.92.157.29");
            assertEquals(200, response.getStatus());
            assertEquals("北京市", mapper.readTree(response.getContentAsByteArray()).get("previousLocation").asString());
        }
    }

    /** 直接设置测试容器的连接地址，生产代码仍只使用服务端获取的 IP。 */
    private MockHttpServletResponse completeLogin(String accountId, String ip) throws Exception {
        var request = new MockHttpServletRequest();
        request.setRemoteAddr(ip);
        var response = new MockHttpServletResponse();
        var user = new LoginUser(UUID.fromString(accountId), phone, "");
        var auth = new PreAuthenticatedAuthenticationToken(user, null, user.getAuthorities());
        loginSuccessHandler.onAuthenticationSuccess(request, response, auth);
        return response;
    }

    @Test
    @DisplayName("登录记录只允许本人查询，拒绝匿名请求和其他标签页的账号标识")
    void loginRecordsRequireMatchingAccount() throws Exception {
        String path = "/account/login-records";
        try (var owner = new Browser(); var other = new Browser()) {
            assertEquals(401, owner.send(path, null).statusCode());
            owner.signUp(phone);
            other.userAgent = "Android Chrome/120.0 Mobile Safari/537.36 MicroMessenger/8.0";
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            var response = other.send(path + "?accountId=" + owner.expected, null);
            assertEquals(200, response.statusCode());
            var records = mapper.readTree(response.body());
            assertEquals(1, records.size());
            assertEquals("Android · 微信", records.get(0).get("device").asString());
            assertFalse(owner.send(path, null).body().contains("微信"));
            other.expected = owner.expected;
            assertEquals(403, other.send(path, null).statusCode());
            other.expected = null;
            assertEquals(400, other.send(path, null).statusCode());
            assertEquals(403, owner.send(path, "{}").statusCode());
        }
    }

    @Test
    @DisplayName("仅保留本账号最近五十次成功登录，旧手机号不能追加记录")
    void loginHistoryIsBoundedPerAccount() throws Exception {
        String path = "/account/login-records";
        try (var owner = new Browser(); var other = new Browser()) {
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            UUID ownerId = UUID.fromString(owner.expected);
            var stale = new LoginUser(ownerId, "13800000000", "");
            assertFalse(loginRecordService.confirmLogin(stale, "127.0.0.1", null).confirmed());
            assertEquals(1, loginRecordService.listRecent(ownerId).size());
            for (int index = 1; index <= 50; index++) {
                jdbc.sql("INSERT INTO login_records (account_id, login_time, ip, device) VALUES (?, ?, ?, ?)")
                        .params(owner.expected, 1L, "192.0.2." + index, "Windows").update();
            }
            var user = new LoginUser(ownerId, phone, "");
            assertTrue(loginRecordService.confirmLogin(user, "2001:db8::1", null).confirmed());
            var records = mapper.readTree(owner.send(path, null).body());
            assertEquals(50, records.size());
            assertEquals("2001:db8::1", records.get(0).get("ip").asString());
            assertEquals("未知", records.get(0).get("ipLocation").asString());
            assertEquals("未知设备", records.get(0).get("device").asString());
            assertEquals("192.0.2.2", records.get(49).get("ip").asString());
            assertEquals(50, jdbc.sql("SELECT COUNT(*) FROM login_records WHERE account_id = ?")
                    .param(owner.expected).query(Integer.class).single());
            assertEquals(1, mapper.readTree(other.send(path, null).body()).size());
        }
    }

    @Test
    @DisplayName("验证码登录轮换会话并保留账号归属，退出后不能复用验证码")
    void smsLoginRotatesSessionAndKeepsAccount() throws Exception {
        String code = "012345";
        String path = "/resumes/" + id;
        String otherPhone = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        try (var owner = new Browser(); var other = new Browser(); var browser = new Browser()) {
            owner.signUp(phone);
            other.signUp(otherPhone);
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            browser.session();
            var result = browser.requestLoginCode(" " + phone + " ");
            assertEquals(204, result.statusCode());
            assertTrue(result.body().isEmpty());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendLogin(eq(phone), anyString(), version.capture());
            assertFalse(version.getValue().isBlank());
            when(inbox.consumeLogin(phone, version.getValue(), code)).thenReturn(true, false);
            assertEquals(422, browser.loginByCode(otherPhone, code));
            assertEquals(422, browser.loginByCode(phone, "123456"));
            assertEquals(422, browser.resetPassword(phone, code, "654321", "654321"));
            assertEquals(401, browser.send(path, null).statusCode());
            String previousId = browser.sessionId();
            assertEquals(204, browser.loginByCode(" " + phone + " ", code));
            assertNotEquals(previousId, browser.sessionId());
            // 认证前的防跨站请求令牌不得再用于写操作。
            assertEquals(403, browser.send("/auth/logout", "").statusCode());
            assertEquals(owner.expected, mapper.readTree(browser.session()).get("user").get("id").asString());
            browser.expected = other.expected;
            assertEquals(403, browser.send(path, null).statusCode());
            browser.expected = owner.expected;
            assertEquals(200, browser.send(path, null).statusCode());
            assertEquals(404, other.send(path, null).statusCode());
            assertEquals(204, browser.send("/auth/logout", "").statusCode());
            browser.session();
            assertEquals(422, browser.loginByCode(phone, code));
            assertEquals(204, browser.login(phone, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("修改密码会使其他设备的验证码登录会话和未使用的旧验证码失效")
    void passwordChangeExpiresSmsSessionsAndPendingCodes() throws Exception {
        String code = "045678";
        try (var owner = new Browser(); var device = new Browser(); var pending = new Browser()) {
            owner.signUp(phone);
            device.session();
            pending.session();
            assertEquals(204, device.requestLoginCode(phone).statusCode());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendLogin(eq(phone), anyString(), version.capture());
            when(inbox.consumeLogin(phone, version.getValue(), code)).thenReturn(true);
            assertEquals(204, device.loginByCode(phone, code));
            device.session();
            device.expected = owner.expected;
            assertEquals(200, device.send("/account/profile", null).statusCode());
            assertEquals(204, pending.requestLoginCode(phone).statusCode());
            String pendingCode = "089012";
            when(inbox.consumeLogin(phone, version.getValue(), pendingCode)).thenReturn(true);
            assertEquals(204, owner.changePassword(TEST_PASSWORD, "654321", "654321"));
            assertEquals(401, device.send("/resumes", null).statusCode());
            assertEquals(422, pending.loginByCode(phone, pendingCode));
            assertEquals(200, owner.send("/resumes", null).statusCode());
        }
    }

    @Test
    @DisplayName("手机号格式受限，旧版邮箱参数不能注册或登录")
    void rejectsEmailAndInvalidPhones() throws Exception {
        try (var browser = new Browser()) {
            browser.session();
            for (String invalid : new String[]{"", "1380000000", "138000000000", "12345678901",
                    "1380000000a", "test@example.org", "+8613800000000"}) {
                assertEquals(400, browser.register(invalid, TEST_PASSWORD));
            }
            String oldBody = """
                    {"email":"test@example.org","password":"%s"}
                    """.formatted(TEST_PASSWORD);
            assertEquals(400, browser.send("/auth/register", oldBody).statusCode());
            assertEquals(201, browser.register(phone, TEST_PASSWORD));
            String emailLogin = "email=" + phone + "&password=" + TEST_PASSWORD;
            assertEquals(401, browser.send("/auth/login", emailLogin).statusCode());
            assertEquals(204, browser.login(phone, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("联系邮箱可重复、可清空，与登录凭据和简历相互独立")
    void contactEmailIsOptionalAndIsolated() throws Exception {
        String path = "/account/profile";
        String contact = "{\"email\":\"hello@example.org\"}";
        String empty = "{\"email\":\"\"}";
        try (var owner = new Browser(); var other = new Browser(); var returning = new Browser()) {
            assertEquals(401, owner.send(path, null).statusCode());
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            assertEquals(empty, owner.send(path, null).body());
            assertEquals(400, owner.send(path, "{\"email\":\"invalid\"}").statusCode());
            assertEquals(200, owner.send("/resumes/" + id, change(0, false)).statusCode());
            assertEquals(204, owner.send(path, contact).statusCode());
            assertEquals(contact, owner.send(path, null).body());
            assertEquals(empty, other.send(path, null).body());
            assertEquals(204, other.send(path, contact).statusCode());
            assertEquals(204, other.send(path, empty).statusCode());
            assertEquals(empty, other.send(path, null).body());
            other.expected = owner.expected;
            assertEquals(403, other.send(path, null).statusCode());
            assertEquals(403, other.send(path, empty).statusCode());
            returning.session();
            assertEquals(401, returning.login("hello@example.org", TEST_PASSWORD));
            assertEquals(204, returning.login(phone, TEST_PASSWORD));
            returning.expected = owner.expected;
            assertEquals(contact, returning.send(path, null).body());
            var doc = mapper.readTree(returning.send("/resumes/" + id, null).body()).get("document");
            assertEquals("", doc.get("basic").get("email").asString());
        }
    }

    /** 构造不同尺寸的测试缩略图，避免在测试代码中保存真实照片。 */
    private String avatar(int width, int height) throws Exception {
        var image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(image, "JPEG", bytes);
        return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(bytes.toByteArray());
    }

    @Test
    @DisplayName("头像昵称只属于本人，登录后可恢复，旧客户端更新邮箱时不覆盖新资料")
    void profilePersistsAndIsIsolated() throws Exception {
        String path = "/account/profile";
        String data = mapper.writeValueAsString(Map.of("email", "", "nickname", "  简页用户🌿  ",
                "avatar", avatar(256, 256)));
        try (var owner = new Browser(); var other = new Browser(); var returning = new Browser()) {
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            assertEquals(200, owner.send("/resumes/" + id, change(0, false)).statusCode());
            assertEquals(204, owner.send(path, data).statusCode());
            var saved = mapper.readTree(owner.send(path, null).body());
            assertEquals("简页用户🌿", saved.get("nickname").asString());
            String avatar = saved.get("avatar").asString();
            assertTrue(avatar.startsWith("data:image/jpeg;base64,/9j/"));
            assertFalse(owner.session().contains("avatar"));
            assertFalse(owner.send("/resumes/" + id, null).body().contains("简页用户"));
            assertEquals("{\"email\":\"\"}", other.send(path, null).body());
            other.expected = owner.expected;
            assertEquals(403, other.send(path, data).statusCode());
            assertEquals(204, owner.send(path, "{\"email\":\"contact@example.org\"}").statusCode());
            returning.session();
            assertEquals(204, returning.login(phone, TEST_PASSWORD));
            returning.expected = owner.expected;
            // 登录后令牌已轮换，保存前需和浏览器一样重新读取会话。
            returning.session();
            var restored = mapper.readTree(returning.send(path, null).body());
            assertEquals("contact@example.org", restored.get("email").asString());
            assertEquals("简页用户🌿", restored.get("nickname").asString());
            assertEquals(avatar, restored.get("avatar").asString());
            assertEquals(204, returning.send(path, "{\"email\":\"\",\"avatar\":\"\",\"nickname\":\"  \"}").statusCode());
            assertEquals("{\"email\":\"\"}", owner.send(path, null).body());
        }
    }

    @Test
    @DisplayName("拒绝超长和多行昵称、外部图片、伪造图像及超限头像，原资料保持不变")
    void profileRejectsInvalidUpdates() throws Exception {
        String path = "/account/profile";
        try (var owner = new Browser()) {
            owner.signUp(phone);
            String valid = mapper.writeValueAsString(Map.of("email", "", "nickname", "🌿".repeat(24)));
            assertEquals(204, owner.send(path, valid).statusCode());
            var initial = mapper.readTree(owner.send(path, null).body());
            for (String name : new String[]{"星".repeat(25), "多行\n昵称", "不可\u0000见"}) {
                String body = mapper.writeValueAsString(Map.of("email", "", "nickname", name));
                assertEquals(400, owner.send(path, body).statusCode());
            }
            for (String invalid : new String[]{"https://example.org/image.jpg", "data:image/svg+xml,<svg/>",
                    "data:image/jpeg;base64,????", "data:image/jpeg;base64,ZmFrZQ==",
                    avatar(257, 257), avatar(64, 32), "A".repeat(180_001)}) {
                String body = mapper.writeValueAsString(Map.of("email", "", "nickname", "新昵称", "avatar", invalid));
                assertEquals(400, owner.send(path, body).statusCode());
            }
            assertEquals(initial, mapper.readTree(owner.send(path, null).body()));
        }
    }

    @Test
    @DisplayName("找回密码仅允许匿名会话，未注册手机号返回相同结果且不投递验证码")
    void resetRequiresAnonymousSessionAndCsrf() throws Exception {
        try (var browser = new Browser()) {
            assertEquals(403, browser.requestCode(phone).statusCode());
            assertEquals(403, browser.resetPassword(phone, "000001", "abcdef", "abcdef"));
            assertTrue(mapper.readTree(browser.session()).get("localSmsEnabled").asBoolean());
            assertEquals(400, browser.requestCode("invalid").statusCode());
            var response = browser.requestCode(phone);
            assertEquals(204, response.statusCode());
            assertTrue(response.body().isEmpty());
            verify(inbox).sendReset(eq(phone), anyString(), eq(""));
            assertEquals(422, browser.resetPassword(phone, "000001", "abcdef", "abcdef"));
            browser.signUp(phone);
            assertEquals(403, browser.requestCode(phone).statusCode());
            assertEquals(403, browser.resetPassword(phone, "000001", "abcdef", "abcdef"));
        }
    }

    @Test
    @DisplayName("找回密码会核销验证码、使旧会话失效，并保留原简历和账号归属")
    void recoverPasswordWithSmsCode() throws Exception {
        String next = "654321";
        String code = "012345";
        String resume = "/resumes/" + id;
        try (var owner = new Browser(); var recovery = new Browser(); var other = new Browser()) {
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            assertEquals(200, owner.send(resume, change(0, false)).statusCode());
            recovery.session();
            var response = recovery.requestCode(phone);
            assertEquals(204, response.statusCode());
            assertTrue(response.body().isEmpty());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendReset(eq(phone), anyString(), version.capture());
            assertFalse(version.getValue().isBlank());
            when(inbox.consumeReset(phone, version.getValue(), code)).thenReturn(true);
            assertEquals(400, recovery.resetPassword(phone, "12345", next, next));
            assertEquals(400, recovery.resetPassword(phone, code, next, "different"));
            assertEquals(400, recovery.resetPassword(phone, code, "short", "short"));
            assertEquals(400, recovery.resetPassword(phone, code, "      ", "      "));
            assertEquals(422, recovery.resetPassword(phone, "123456", next, next));
            assertEquals(200, owner.send(resume, null).statusCode());
            assertEquals(204, recovery.resetPassword(phone, code, next, next));
            assertEquals(422, recovery.resetPassword(phone, code, "abcdef", "abcdef"));
            verify(inbox).consumeReset(phone, version.getValue(), code);
            assertEquals(401, owner.send(resume, null).statusCode());
            assertEquals(200, other.send("/account/profile", null).statusCode());
            assertEquals(401, recovery.send(resume, null).statusCode());
            assertEquals(401, recovery.login(phone, TEST_PASSWORD));
            assertEquals(204, recovery.login(phone, next));
            assertTrue(recovery.session().contains(owner.expected));
            recovery.expected = owner.expected;
            assertEquals(200, recovery.send(resume, null).statusCode());
        }
    }

    @Test
    @DisplayName("注销仅开放给登录本人，要求验证码、明确确认和防跨站请求令牌")
    void cancellationRequiresOwnerConfirmationAndCsrf() throws Exception {
        try (var owner = new Browser()) {
            owner.session();
            assertEquals(401, owner.requestCancellationCode().statusCode());
            assertEquals(401, owner.cancelAccount("012345", true));
            owner.signUp(phone);
            String csrf = owner.csrf;
            owner.csrf = null;
            assertEquals(403, owner.requestCancellationCode().statusCode());
            assertEquals(403, owner.cancelAccount("012345", true));
            owner.csrf = csrf;
            String ownerId = owner.expected;
            owner.expected = UUID.randomUUID().toString();
            assertEquals(403, owner.requestCancellationCode().statusCode());
            assertEquals(403, owner.cancelAccount("012345", true));
            owner.expected = ownerId;
            assertEquals(400, owner.cancelAccount("012345", false));
            assertEquals(400, owner.send("/account/cancel", "{\"code\":\"012345\"}").statusCode());
            assertEquals(400, owner.send("/account/cancel", "{\"confirmed\":true}").statusCode());
            assertEquals(400, owner.cancelAccount("01234", true));
            assertEquals(400, owner.cancelAccount("12345a", true));
            assertEquals(422, owner.cancelAccount("012345", true));
            when(inbox.isEnabled()).thenReturn(false);
            assertEquals(503, owner.requestCancellationCode().statusCode());
            assertEquals(503, owner.cancelAccount("012345", true));
            assertTrue(owner.session().contains(ownerId));
        }
    }

    @Test
    @DisplayName("注销验证码绑定当前账号、会话和密码，改密后不能复用")
    void cancellationCodeIsBoundToSessionAndCredentials() throws Exception {
        String code = "001234";
        try (var owner = new Browser(); var device = new Browser()) {
            owner.signUp(phone);
            device.session();
            assertEquals(204, device.login(phone, TEST_PASSWORD));
            device.session();
            device.expected = owner.expected;
            var response = owner.requestCancellationCode();
            assertEquals(204, response.statusCode());
            assertTrue(response.body().isEmpty());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendCancellation(eq(phone), anyString(), version.capture());
            assertFalse(version.getValue().isBlank());
            when(inbox.consumeCancellation(phone, version.getValue(), code)).thenReturn(true);
            assertEquals(422, device.cancelAccount(code, true));
            assertEquals(204, owner.changePassword(TEST_PASSWORD, "654321", "654321"));
            assertEquals(422, owner.cancelAccount(code, true));
            assertTrue(owner.session().contains(phone));
        }
    }

    @Test
    @DisplayName("注销清除本人所有简历及历史副本，保留他人和未领取的数据，重新注册不继承旧账号")
    void cancellationDeletesOnlyOwnedDataAndEndsSessions() throws Exception {
        String workspace = UUID.randomUUID().toString();
        String untouched = UUID.randomUUID().toString();
        String legacy = UUID.randomUUID().toString();
        String otherId = UUID.randomUUID().toString();
        String code = "001234";
        insertLegacyResume(workspace, legacy);
        insertLegacyResume(untouched, UUID.randomUUID().toString());
        try (var owner = new Browser(); var device = new Browser(); var other = new Browser();
             var fresh = new Browser()) {
            owner.legacyCookie(workspace);
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            assertEquals(200, owner.send("/auth/legacy", "").statusCode());
            assertEquals(200, owner.send("/resumes/" + id, change(0, true)).statusCode());
            assertEquals(200, other.send("/resumes/" + otherId, change(0, false).replace(id, otherId)).statusCode());
            device.session();
            assertEquals(204, device.login(phone, TEST_PASSWORD));
            device.session();
            device.expected = owner.expected;
            assertEquals(204, owner.requestCancellationCode().statusCode());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendCancellation(eq(phone), anyString(), version.capture());
            when(inbox.consumeCancellation(phone, version.getValue(), code)).thenReturn(true, false);
            assertEquals(422, owner.cancelAccount("999999", true));
            assertEquals(200, owner.send("/resumes/" + legacy, null).statusCode());
            assertEquals(204, owner.cancelAccount(code, true));
            assertEquals(401, owner.send("/resumes", null).statusCode());
            assertEquals(401, device.send("/resumes", null).statusCode());
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM accounts WHERE id = ?")
                    .param(owner.expected).query(Integer.class).single());
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM login_records WHERE account_id = ?")
                    .param(owner.expected).query(Integer.class).single());
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM resumes WHERE owner_id = ?")
                    .param(owner.expected).query(Integer.class).single());
            assertEquals(0, jdbc.sql("SELECT COUNT(*) FROM legacy_resumes WHERE workspace_id = ?")
                    .param(workspace).query(Integer.class).single());
            assertEquals(1, jdbc.sql("SELECT COUNT(*) FROM legacy_resumes WHERE workspace_id = ?")
                    .param(untouched).query(Integer.class).single());
            assertEquals(200, other.send("/resumes/" + otherId, null).statusCode());
            fresh.session();
            assertEquals(401, fresh.login(phone, TEST_PASSWORD));
            fresh.signUp(phone);
            assertNotEquals(owner.expected, fresh.expected);
            assertEquals("[]", fresh.send("/resumes", null).body());
            assertEquals(422, fresh.cancelAccount(code, true));
        }
    }

    @Test
    @DisplayName("删除账号失败时，当前简历和已领取的历史副本一并回滚")
    void failedCancellationRollsBackAllResumes() throws Exception {
        String workspace = UUID.randomUUID().toString();
        insertLegacyResume(workspace, id);
        try (var owner = new Browser()) {
            owner.legacyCookie(workspace);
            owner.signUp(phone);
            assertEquals(200, owner.send("/auth/legacy", "").statusCode());
            // 仅在 H2 内存库中增加外键，模拟账号仍被其他业务记录引用。
            jdbc.sql("CREATE TABLE cancellation_blocker (owner_id CHAR(36) REFERENCES accounts(id))").update();
            jdbc.sql("INSERT INTO cancellation_blocker (owner_id) VALUES (?)").param(owner.expected).update();
            when(inbox.consumeCancellation(eq(phone), anyString(), eq("012345"))).thenReturn(true);
            var user = new LoginUser(UUID.fromString(owner.expected), phone, "");
            var request = new CancelAccountDTO("012345", true);
            assertThrows(DataIntegrityViolationException.class,
                    () -> cancellationService.cancel(user, owner.sessionId(), request));
            assertEquals(200, owner.send("/resumes/" + id, null).statusCode());
            assertEquals(1, jdbc.sql("SELECT COUNT(*) FROM legacy_resumes WHERE claimed_by = ?")
                    .param(owner.expected).query(Integer.class).single());
            assertTrue(owner.session().contains(owner.expected));
        }
    }

    @Test
    @DisplayName("换号要求已登录的本人会话、正确的跨站请求令牌和未占用的新手机号")
    void phoneChangeRequiresAuthenticatedOwnerAndValidInput() throws Exception {
        String next = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        String taken = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        try (var owner = new Browser(); var other = new Browser()) {
            owner.session();
            assertEquals(401, owner.requestPhoneCode(next, "OLD").statusCode());
            assertEquals(401, owner.changePhone(next, "012345", "065432"));
            owner.signUp(phone);
            other.signUp(taken);
            String csrf = owner.csrf;
            owner.csrf = null;
            assertEquals(403, owner.requestPhoneCode(next, "NEW").statusCode());
            assertEquals(403, owner.changePhone(next, "012345", "065432"));
            owner.csrf = csrf;
            String accountId = owner.expected;
            owner.expected = other.expected;
            assertEquals(403, owner.requestPhoneCode(next, "OLD").statusCode());
            assertEquals(403, owner.changePhone(next, "012345", "065432"));
            owner.expected = accountId;
            assertEquals(400, owner.requestPhoneCode(next, "OTHER").statusCode());
            assertEquals(400, owner.requestPhoneCode("abc", "NEW").statusCode());
            assertEquals(400, owner.requestPhoneCode(phone, "OLD").statusCode());
            assertEquals(400, owner.changePhone(phone, "012345", "065432"));
            assertEquals(400, owner.changePhone(next, "", "065432"));
            assertEquals(400, owner.changePhone(next, "012345", "12345x"));
            assertEquals(409, owner.requestPhoneCode(taken, "NEW").statusCode());
            assertEquals(409, owner.changePhone(taken, "012345", "065432"));
            when(inbox.isEnabled()).thenReturn(false);
            assertEquals(503, owner.requestPhoneCode(next, "OLD").statusCode());
            assertEquals(503, owner.changePhone(next, "012345", "065432"));
            assertTrue(owner.session().contains(phone));
            assertTrue(other.session().contains(taken));
        }
    }

    @Test
    @DisplayName("登录验证码已通过但会话尚未建立时发生换号，旧手机号不能保留登录状态")
    void pendingLoginCannotSurvivePhoneChange() throws Exception {
        String next = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        try (var browser = new Browser()) {
            browser.session();
            assertEquals(201, browser.register(phone, TEST_PASSWORD));
            when(inbox.consumeLogin(eq(phone), anyString(), eq("012345"))).thenAnswer(invocation -> {
                // 模拟读取账号之后、登记会话之前，另一设备完成了换号。
                jdbc.sql("UPDATE accounts SET phone = ? WHERE phone = ?").params(next, phone).update();
                return true;
            });
            assertEquals(401, browser.loginByCode(phone, "012345"));
            assertEquals(401, browser.send("/resumes", null).statusCode());
            browser.session();
            assertEquals(204, browser.login(next, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("换号验证码绑定会话和目标号码，成功后所有设备重新登录，账号、邮箱和简历保留")
    void changePhoneRequiresBothCodesAndKeepsAccount() throws Exception {
        String next = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        String different = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        String oldCode = "012345";
        String newCode = "065432";
        String path = "/resumes/" + id;
        String profile = "{\"email\":\"contact@example.org\"}";
        try (var owner = new Browser(); var device = new Browser(); var returning = new Browser()) {
            owner.signUp(phone);
            assertEquals(204, owner.send("/account/profile", profile).statusCode());
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            device.session();
            assertEquals(204, device.login(phone, TEST_PASSWORD));
            device.session();
            device.expected = owner.expected;
            var oldResponse = owner.requestPhoneCode(next, "OLD");
            var newResponse = owner.requestPhoneCode(next, "NEW");
            assertEquals(204, oldResponse.statusCode());
            assertEquals(204, newResponse.statusCode());
            assertTrue(oldResponse.body().isEmpty() && newResponse.body().isEmpty());
            var version = ArgumentCaptor.forClass(String.class);
            verify(inbox).sendOldPhoneCode(eq(phone), anyString(), version.capture());
            assertFalse(version.getValue().isBlank());
            verify(inbox).sendNewPhoneCode(eq(next), anyString(), eq(version.getValue()));
            when(inbox.consumePhoneChange(phone, next, version.getValue(), oldCode, newCode))
                    .thenReturn(true, false);
            assertEquals(422, owner.changePhone(next, oldCode, "111111"));
            assertEquals(422, owner.changePhone(next, "222222", newCode));
            assertEquals(422, owner.changePhone(next, newCode, oldCode));
            assertEquals(422, device.changePhone(next, oldCode, newCode));
            assertEquals(422, owner.changePhone(different, oldCode, newCode));
            assertTrue(owner.session().contains(phone));
            assertEquals(204, owner.changePhone(next, oldCode, newCode));
            assertEquals(401, owner.send(path, null).statusCode());
            assertEquals(401, device.send(path, null).statusCode());
            returning.session();
            assertEquals(401, returning.login(phone, TEST_PASSWORD));
            assertEquals(204, returning.login(next, TEST_PASSWORD));
            assertEquals(owner.expected, mapper.readTree(returning.session()).get("user").get("id").asString());
            returning.expected = owner.expected;
            assertEquals(profile, returning.send("/account/profile", null).body());
            assertEquals(200, returning.send(path, null).statusCode());
        }
    }

    @Test
    @DisplayName("修改密码校验会话、跨站请求令牌、原密码和两次输入的新密码")
    void rejectsInvalidPasswordChanges() throws Exception {
        String next = "654321";
        try (var owner = new Browser(); var returning = new Browser()) {
            owner.session();
            assertEquals(401, owner.changePassword(TEST_PASSWORD, next, next));
            owner.signUp(phone);
            String csrf = owner.csrf;
            owner.csrf = null;
            assertEquals(403, owner.changePassword(TEST_PASSWORD, next, next));
            owner.csrf = csrf;
            String accountId = owner.expected;
            owner.expected = UUID.randomUUID().toString();
            assertEquals(403, owner.changePassword(TEST_PASSWORD, next, next));
            owner.expected = accountId;
            assertEquals(400, owner.changePassword(TEST_PASSWORD, next, "123789"));
            assertEquals(400, owner.changePassword(TEST_PASSWORD, TEST_PASSWORD, TEST_PASSWORD));
            for (String invalid : new String[]{"", "     ", "      ", "12345", "a".repeat(129)}) {
                assertEquals(400, owner.changePassword(TEST_PASSWORD, invalid, invalid));
            }
            assertEquals(400, owner.changePassword(" ", next, next));
            assertEquals(422, owner.changePassword("wrong", next, next));
            assertEquals(200, owner.send("/account/profile", null).statusCode());
            returning.session();
            assertEquals(204, returning.login(phone, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("改密只更新本人密码，保留当前会话、邮箱和简历，其他设备需重新登录")
    void changePasswordKeepsProfileAndExpiresOtherSessions() throws Exception {
        String next = "654321";
        String contact = "{\"email\":\"contact@example.org\"}";
        String profile = "/account/profile";
        String resume = "/resumes/" + id;
        String otherPhone = Long.toString(PHONE_SEQUENCE.incrementAndGet());
        try (var owner = new Browser(); var otherDevice = new Browser();
             var otherAccount = new Browser(); var returning = new Browser()) {
            owner.signUp(phone);
            otherAccount.signUp(otherPhone);
            otherDevice.session();
            assertEquals(204, otherDevice.login(phone, TEST_PASSWORD));
            otherDevice.session();
            otherDevice.expected = owner.expected;
            assertEquals(204, owner.send(profile, contact).statusCode());
            assertEquals(200, owner.send(resume, change(0, false)).statusCode());
            assertEquals(204, owner.changePassword(TEST_PASSWORD, next, next));
            assertEquals(401, otherDevice.send(profile, null).statusCode());
            assertEquals(200, otherAccount.send(profile, null).statusCode());
            assertEquals(contact, owner.send(profile, null).body());
            assertEquals(200, owner.send(resume, null).statusCode());
            assertEquals(422, owner.changePassword(TEST_PASSWORD, "abcdef", "abcdef"));
            String hash = jdbc.sql("SELECT password_hash FROM accounts WHERE phone = ?")
                    .param(phone).query(String.class).single();
            assertNotEquals(next, hash);
            assertFalse(owner.session().contains(hash));
            returning.session();
            assertEquals(401, returning.login(phone, TEST_PASSWORD));
            assertEquals(204, returning.login(phone, next));
            assertTrue(returning.session().contains(owner.expected));
            assertEquals(204, otherAccount.send("/auth/logout", "").statusCode());
            otherAccount.session();
            assertEquals(204, otherAccount.login(otherPhone, TEST_PASSWORD));
        }
    }

    @Test
    @DisplayName("旧账号绑定手机号前不能通过邮箱登录，绑定后保留原密码、邮箱和简历")
    void existingAccountKeepsItsResumesAfterBindingPhone() throws Exception {
        try (var owner = new Browser(); var returning = new Browser()) {
            owner.signUp(phone);
            String path = "/resumes/" + id;
            assertEquals(200, owner.send(path, change(0, false)).statusCode());
            assertEquals(204, owner.send("/auth/logout", "").statusCode());
            String email = "old@example.org";
            // 模拟 V3 升级后旧账号尚未核实手机号的状态。
            jdbc.sql("UPDATE accounts SET phone = NULL, email = ? WHERE id = ?")
                    .params(email, owner.expected).update();
            returning.session();
            assertEquals(401, returning.login(email, TEST_PASSWORD));
            assertEquals(401, returning.login(phone, TEST_PASSWORD));
            jdbc.sql("UPDATE accounts SET phone = ? WHERE id = ? AND phone IS NULL")
                    .params(phone, owner.expected).update();
            assertEquals(204, returning.login(phone, TEST_PASSWORD));
            assertTrue(returning.session().contains(owner.expected));
            returning.expected = owner.expected;
            var profile = mapper.readTree(returning.send("/account/profile", null).body());
            assertEquals(email, profile.get("email").asString());
            assertEquals(200, returning.send(path, null).statusCode());
        }
    }

    @Test
    @DisplayName("重复请求不会额外递增版本，旧版本不能覆盖新内容")
    void retriesConflictsAndRestores() throws Exception {
        try (var owner = new Browser()) {
            owner.signUp(phone);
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
    @DisplayName("列表摘要仅包含本人的搜索与展示字段，并随保存和回收站状态更新")
    void summariesTrackCurrentRevisionWithoutBody() throws Exception {
        String list = "/resumes?view=summary";
        try (var owner = new Browser(); var other = new Browser()) {
            assertEquals(401, owner.send(list, null).statusCode());
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            String path = "/resumes/" + id;
            String body = change(0, false)
                    .replace("\"email\":\"\"", "\"email\":\"resume@example.org\"")
                    .replace("\"phone\":\"\"", "\"phone\":\"13900000001\"")
                    .replace("\"note\":\"\"", "\"note\":\"待投递\"")
                    .replace("\"photo\":\"\"", "\"photo\":\"/sample.png\"");
            assertEquals(200, owner.send(path, body).statusCode());
            assertEquals("[]", other.send(list, null).body());
            assertEquals(mapper.readTree("""
                    [{"id":"%s","revision":1,"title":"开发工程师","note":"待投递","name":"示例",
                      "phone":"13900000001","email":"resume@example.org","updated":123,"trash":false}]
                    """.formatted(id)), mapper.readTree(owner.send(list, null).body()));
            assertEquals(200, owner.send(path, change(1, true)).statusCode());
            var trashed = mapper.readTree(owner.send(list, null).body()).get(0);
            assertEquals(2, trashed.get("revision").asInt());
            assertEquals("", trashed.get("note").asString());
            assertTrue(trashed.get("trash").asBoolean());
            assertEquals(200, owner.send(path, change(2, false)).statusCode());
            assertFalse(mapper.readTree(owner.send(list, null).body()).get(0).get("trash").asBoolean());
        }
    }

    @Test
    @DisplayName("知道其他用户的简历标识也不能读取或修改简历")
    void accountsAreIsolatedEvenWhenIdsAreKnown() throws Exception {
        try (var owner = new Browser(); var other = new Browser(); var returning = new Browser()) {
            owner.signUp(phone);
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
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
            assertEquals(204, returning.login(phone, TEST_PASSWORD));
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
            owner.signUp(phone);
            assertEquals("[]", owner.send("/resumes", null).body());
            assertTrue(owner.session().contains("\"legacyCount\":1"));
            assertEquals("{\"count\":1}", owner.send("/auth/legacy", "").body());
            assertEquals(200, owner.send("/resumes/" + id, null).statusCode());
            assertEquals("开发工程师", mapper.readTree(owner.send("/resumes?view=summary", null).body())
                    .get(0).get("title").asString());
            other.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));
            assertEquals("{\"count\":0}", other.send("/auth/legacy", "").body());
            assertEquals("[]", other.send("/resumes", null).body());
        }
    }

    @Test
    @DisplayName("拒绝非法模板、外部照片及不匹配的简历标识")
    void rejectsInvalidPayloads() throws Exception {
        try (var owner = new Browser()) {
            owner.signUp(phone);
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
            owner.signUp(phone);
            assertEquals(200, owner.send("/resumes/" + id, change(0, true)).statusCode());
            claimant.legacyCookie(workspace);
            claimant.signUp(Long.toString(PHONE_SEQUENCE.incrementAndGet()));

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
            browser.signUp(phone);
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
