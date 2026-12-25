package com.jianye.resume.cache;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import com.jianye.resume.exception.BusinessException;
import org.springframework.core.env.Environment;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/**
 * 本地开发专用的模拟短信收件箱。验证码只供开发者从本机 Redis 查看，不经接口返回。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Component
public class LocalSmsInbox {

    /** 每种用途使用独立的收件箱、冷却时间和错误计数，换号时区分原号和新号。 */
    private static final String REGISTER_PREFIX = "jianye:local:register:";
    private static final String LOGIN_PREFIX = "jianye:local:login:";
    private static final String RESET_PREFIX = "jianye:local:reset:";
    private static final String CANCEL_PREFIX = "jianye:local:cancel:";
    private static final String OLD_PHONE_PREFIX = "jianye:local:change:old:";
    private static final String NEW_PHONE_PREFIX = "jianye:local:change:new:";
    private static final String REGISTER_VERSION = "register";
    private static final Set<String> LOCAL_HOSTS = Set.of("127.0.0.1", "::1", "localhost");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int CODE_RANGE = 1_000_000;

    /**
     * 一次完成来源限流、号码冷却和验证码替换。不符合投递条件的号码同样参与限流。
     * 新验证码有效期为 5 分钟，每个号码 60 秒内只可发送一次、每小时最多 5 次。
     */
    private static final DefaultRedisScript<Long> SEND = new DefaultRedisScript<>("""
            if redis.call('exists', KEYS[2]) == 1 then return 0 end
            if tonumber(redis.call('get', KEYS[3]) or '0') >= 5 then return 0 end
            if tonumber(redis.call('get', KEYS[4]) or '0') >= 20 then return 0 end
            if redis.call('incr', KEYS[4]) == 1 then redis.call('expire', KEYS[4], 600) end
            if redis.call('incr', KEYS[3]) == 1 then redis.call('expire', KEYS[3], 3600) end
            redis.call('set', KEYS[2], '1', 'EX', 60)
            redis.call('del', KEYS[1])
            if ARGV[1] ~= '' then
                redis.call('hmset', KEYS[1], 'version', ARGV[1], 'code', ARGV[2], 'attempts', 0)
                redis.call('expire', KEYS[1], 300)
            end
            return 1
            """, Long.class);

    /** 校验成功后同时清除本次验证码和指定的关联收件箱，保留各用途的限流记录。 */
    private static final DefaultRedisScript<Long> CONSUME = new DefaultRedisScript<>("""
            local version = redis.call('hget', KEYS[1], 'version')
            if not version or version ~= ARGV[1] then return 0 end
            if redis.call('hget', KEYS[1], 'code') == ARGV[2] then
                redis.call('del', unpack(KEYS))
                return 1
            end
            if redis.call('hincrby', KEYS[1], 'attempts', 1) >= 5 then
                redis.call('del', KEYS[1])
            end
            return 0
            """, Long.class);

    /**
     * 两个验证码同时匹配才一起核销。单侧输错仅增加该侧的错误计数，另一侧的正确码仍可重试。
     * 核销时一并清除原号的登录和找回密码验证码，避免短时间内换回原号时旧码重新生效。
     */
    private static final DefaultRedisScript<Long> CONSUME_PHONE_CHANGE = new DefaultRedisScript<>("""
            local function matches(key, code)
                if redis.call('hget', key, 'version') ~= ARGV[1] then return false end
                if redis.call('hget', key, 'code') == code then return true end
                if redis.call('hincrby', key, 'attempts', 1) >= 5 then
                    redis.call('del', key)
                end
                return false
            end
            local oldValid = matches(KEYS[1], ARGV[2])
            local newValid = matches(KEYS[2], ARGV[3])
            if not oldValid or not newValid then return 0 end
            redis.call('del', unpack(KEYS))
            return 1
            """, Long.class);

    private final StringRedisTemplate redis;
    private final boolean enabled;

    /**
     * 创建本地模拟短信收件箱。
     *
     * @param redis 字符串 Redis 客户端
     * @param environment 仅允许在使用回环地址的开发环境启用模拟短信
     */
    public LocalSmsInbox(StringRedisTemplate redis, Environment environment) {
        this.redis = redis;
        this.enabled = environment.matchesProfiles("local & !prod & !production")
                && LOCAL_HOSTS.contains(environment.getProperty("server.address", ""))
                && LOCAL_HOSTS.contains(environment.getProperty("spring.data.redis.host", ""))
                && !environment.containsProperty("spring.data.redis.url");
    }

    /**
     * 返回各验证码流程共用的本地短信开关。
     *
     * @return 当前环境是否允许模拟短信
     */
    public boolean isEnabled() {
        return enabled;
    }

    /**
     * 只向未注册的手机号投递注册验证码。
     *
     * @param phone 注册手机号
     * @param clientIp 请求来源地址
     * @param available 手机号尚未注册
     */
    public void sendRegistration(String phone, String clientIp, boolean available) {
        send(REGISTER_PREFIX, phone, clientIp, available ? REGISTER_VERSION : "");
    }

    /**
     * 单次核销指定手机号的注册验证码。
     *
     * @param phone 注册手机号
     * @param code 六位验证码
     * @return 是否核销成功
     */
    public boolean consumeRegistration(String phone, String code) {
        return execute(CONSUME, List.of(REGISTER_PREFIX + phone), REGISTER_VERSION, code);
    }

    /**
     * 只向已注册的手机号投递登录验证码。
     *
     * @param phone 登录手机号
     * @param clientIp 请求来源地址
     * @param version 账号凭据版本，未注册手机号传空字符串
     */
    public void sendLogin(String phone, String clientIp, String version) {
        send(LOGIN_PREFIX, phone, clientIp, version);
    }

    /**
     * 核销本次登录验证码，其他用途的验证码不能用于登录。
     *
     * @param phone 登录手机号
     * @param version 当前账号凭据版本
     * @param code 用户输入的验证码
     * @return 是否核销成功
     */
    public boolean consumeLogin(String phone, String version, String code) {
        return execute(CONSUME, List.of(LOGIN_PREFIX + phone), version, code);
    }

    /**
     * 为已注册账号生成并投递六位找回密码验证码。
     *
     * @param phone 登录手机号
     * @param clientIp 请求来源地址
     * @param version 账号凭据版本，未注册手机号传空字符串
     */
    public void sendReset(String phone, String clientIp, String version) {
        send(RESET_PREFIX, phone, clientIp, version);
    }

    private void send(String prefix, String phone, String clientIp, String version) {
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(CODE_RANGE));
        List<String> keys = List.of(prefix + phone, prefix + "cooldown:" + phone,
                prefix + "hour:" + phone, prefix + "ip:" + clientIp);
        if (!execute(SEND, keys, version, code)) {
            throw new BusinessException(BusinessException.Reason.SMS_RATE_LIMITED);
        }
    }

    /**
     * 单次核销与当前账号、手机号和密码版本绑定的验证码。
     *
     * @param phone 登录手机号
     * @param version 账号凭据版本
     * @param code 用户输入的验证码
     * @return 是否核销成功
     */
    public boolean consumeReset(String phone, String version, String code) {
        return execute(CONSUME, List.of(RESET_PREFIX + phone), version, code);
    }

    /**
     * 向当前绑定的手机号发送换号验证码。
     *
     * @param phone 从账号记录读取的原手机号
     * @param clientIp 请求来源地址
     * @param version 本次换号的校验标识
     */
    public void sendOldPhoneCode(String phone, String clientIp, String version) {
        send(OLD_PHONE_PREFIX, phone, clientIp, version);
    }

    /**
     * 向待绑定的手机号发送换号验证码。
     *
     * @param phone 待绑定的新手机号
     * @param clientIp 请求来源地址
     * @param version 本次换号的校验标识
     */
    public void sendNewPhoneCode(String phone, String clientIp, String version) {
        send(NEW_PHONE_PREFIX, phone, clientIp, version);
    }

    /**
     * 校验并同时核销原手机号和新手机号收到的验证码。
     *
     * @param oldPhone 当前绑定的手机号
     * @param newPhone 待绑定的新手机号
     * @param version 本次换号的校验标识
     * @param oldCode 原手机号验证码
     * @param newCode 新手机号验证码
     * @return 两条验证码是否均有效并已核销
     */
    public boolean consumePhoneChange(String oldPhone, String newPhone, String version,
                                      String oldCode, String newCode) {
        List<String> keys = List.of(OLD_PHONE_PREFIX + oldPhone, NEW_PHONE_PREFIX + newPhone,
                LOGIN_PREFIX + oldPhone, RESET_PREFIX + oldPhone, CANCEL_PREFIX + oldPhone);
        return execute(CONSUME_PHONE_CHANGE, keys, version, oldCode, newCode);
    }

    /**
     * 仅向账号当前绑定的手机号投递注销专用验证码。
     *
     * @param phone 服务端读取的手机号
     * @param clientIp 请求来源地址
     * @param version 当前账号凭据和会话的校验标识
     */
    public void sendCancellation(String phone, String clientIp, String version) {
        send(CANCEL_PREFIX, phone, clientIp, version);
    }

    /**
     * 核销注销验证码，并使该号码此前的认证验证码失效，避免重新注册时沿用旧码。
     *
     * @param phone 当前绑定的手机号
     * @param version 当前账号凭据和会话的校验标识
     * @param code 注销专用验证码
     * @return 是否核销成功
     */
    public boolean consumeCancellation(String phone, String version, String code) {
        List<String> keys = List.of(CANCEL_PREFIX + phone, LOGIN_PREFIX + phone, RESET_PREFIX + phone,
                OLD_PHONE_PREFIX + phone, REGISTER_PREFIX + phone, NEW_PHONE_PREFIX + phone);
        return execute(CONSUME, keys, version, code);
    }

    private boolean execute(DefaultRedisScript<Long> script, List<String> keys, String... arguments) {
        if (!enabled) {
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
        try {
            Long result = redis.execute(script, keys, (Object[]) arguments);
            if (result == null) {
                throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
            }
            return result == 1L;
        } catch (DataAccessException exception) {
            // 验证码不可用时禁止绕过校验，异常响应不包含 Redis 参数。
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
    }
}
