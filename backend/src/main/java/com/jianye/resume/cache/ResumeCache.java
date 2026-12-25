package com.jianye.resume.cache;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import com.jianye.resume.event.AccountCancelledEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 按账号、简历和版本隔离的正文缓存。历史版本随过期时间自然淘汰。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@Component
public class ResumeCache {

    /** 缓存异常日志不记录简历正文。 */
    private static final Logger LOGGER = LoggerFactory.getLogger(ResumeCache.class);

    /** 保持与现有缓存键一致。 */
    private static final String KEY_PREFIX = "jianye:resume:v2:";

    /** 注销时分批删除各历史版本，避免一次加载过多键。 */
    private static final int EVICTION_BATCH_SIZE = 100;

    /** 读写简历 JSON 的 Redis 客户端。 */
    private final StringRedisTemplate redisTemplate;

    /** 缓存有效期，设为零时直接读取数据库。 */
    private final Duration ttl;

    /**
     * 配置简历正文缓存。
     *
     * @param redisTemplate 字符串缓存客户端
     * @param ttl 缓存有效期，零表示停用缓存
     */
    public ResumeCache(StringRedisTemplate redisTemplate, @Value("${jianye.cache-ttl}") Duration ttl) {
        this.redisTemplate = redisTemplate;
        this.ttl = ttl;
    }

    /**
     * 仅在数据库事务提交后清理已注销账号的简历缓存，避免回滚时误清其他数据。
     *
     * @param event 已注销账号的标识
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void evictCancelledAccount(AccountCancelledEvent event) {
        if (ttl.isZero()) {
            return;
        }
        String pattern = KEY_PREFIX + event.accountId() + ":*";
        ScanOptions options = ScanOptions.scanOptions().match(pattern).count(EVICTION_BATCH_SIZE).build();
        List<String> keys = new ArrayList<>(EVICTION_BATCH_SIZE);
        try (var cursor = redisTemplate.scan(options)) {
            while (cursor.hasNext()) {
                keys.add(cursor.next());
                if (keys.size() == EVICTION_BATCH_SIZE) {
                    redisTemplate.delete(keys);
                    keys.clear();
                }
            }
            if (!keys.isEmpty()) {
                redisTemplate.delete(keys);
            }
        } catch (RuntimeException exception) {
            // 读取简历前仍需由数据库确认归属，未清理的版本会按原有效期过期。
            LOGGER.warn("注销后的简历缓存清理失败，异常类型为 {}", exception.getClass().getSimpleName());
        }
    }

    /**
     * 读取已确认归属的指定版本，缓存不可用时回源数据库。
     *
     * @param ownerId 当前账号标识
     * @param resumeId 简历标识
     * @param revision 数据库已确认的版本号
     * @param loader 查询同一账号、简历和版本的数据库操作
     * @return 指定版本的正文，版本变化时为空
     */
    public Optional<String> read(UUID ownerId, UUID resumeId, long revision, Supplier<Optional<String>> loader) {
        if (ttl.isZero()) {
            return loader.get();
        }
        String key = KEY_PREFIX + ownerId + ":" + resumeId + ":" + revision;
        try {
            String cached = redisTemplate.opsForValue().get(key);
            if (cached != null) {
                return Optional.of(cached);
            }
        } catch (RuntimeException exception) {
            LOGGER.warn("Redis 读取失败，改从数据库读取，异常类型为 {}", exception.getClass().getSimpleName());
            return loader.get();
        }
        // 数据库异常应向上抛出，不能被当成缓存故障吞掉。
        Optional<String> payload = loader.get();
        try {
            payload.ifPresent(value -> redisTemplate.opsForValue().set(key, value, ttl));
        } catch (RuntimeException exception) {
            LOGGER.warn("Redis 回填失败，异常类型为 {}", exception.getClass().getSimpleName());
        }
        return payload;
    }
}
