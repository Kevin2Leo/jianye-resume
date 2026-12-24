package com.jianye.resume.cache;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;

import com.jianye.resume.exception.BusinessException;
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

    private static final String PREFIX = "jianye:local:reset:";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int CODE_RANGE = 1_000_000;

    /**
     * 一次完成来源限流、号码冷却和验证码替换。未注册的号码同样参与限流，但不投递短信。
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

    /** 校验和删除在同一脚本中执行，并发请求中只有一个能成功核销。 */
    private static final DefaultRedisScript<Long> CONSUME = new DefaultRedisScript<>("""
            local version = redis.call('hget', KEYS[1], 'version')
            if not version or version ~= ARGV[1] then return 0 end
            if redis.call('hget', KEYS[1], 'code') == ARGV[2] then
                redis.call('del', KEYS[1])
                return 1
            end
            if redis.call('hincrby', KEYS[1], 'attempts', 1) >= 5 then
                redis.call('del', KEYS[1])
            end
            return 0
            """, Long.class);

    private final StringRedisTemplate redis;

    /**
     * 创建本地模拟短信收件箱。
     *
     * @param redis 字符串 Redis 客户端
     */
    public LocalSmsInbox(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /**
     * 为已注册账号生成并投递六位验证码。
     *
     * @param phone 登录手机号
     * @param clientIp 请求来源地址
     * @param version 账号凭据版本，未注册手机号传空字符串
     */
    public void send(String phone, String clientIp, String version) {
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(CODE_RANGE));
        List<String> keys = List.of(PREFIX + phone, PREFIX + "cooldown:" + phone,
                PREFIX + "hour:" + phone, PREFIX + "ip:" + clientIp);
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
    public boolean consume(String phone, String version, String code) {
        return execute(CONSUME, List.of(PREFIX + phone), version, code);
    }

    private boolean execute(DefaultRedisScript<Long> script, List<String> keys, String version, String code) {
        try {
            Long result = redis.execute(script, keys, version, code);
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
