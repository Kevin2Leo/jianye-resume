package com.jianye.resume;

import java.time.Duration;
import java.util.UUID;
import java.util.Optional;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

@Component
class ResumeCache {
    private static final Logger log = LoggerFactory.getLogger(ResumeCache.class);
    private final StringRedisTemplate redis;
    private final Duration ttl;

    ResumeCache(StringRedisTemplate redis, @Value("${jianye.cache-ttl}") Duration ttl) {
        this.redis = redis;
        this.ttl = ttl;
    }

    // Only use a revision already verified by MySQL. Old revisions expire independently.
    Optional<String> read(UUID workspace, UUID id, long revision, Supplier<Optional<String>> load) {
        if (ttl.isZero()) return load.get();
        String key = "jianye:resume:v1:" + workspace + ":" + id + ":" + revision;
        try {
            String cached = redis.opsForValue().get(key);
            if (cached != null) return Optional.of(cached);
        } catch (RuntimeException ex) {
            log.warn("Redis read unavailable ({}), using MySQL", ex.getClass().getSimpleName());
            return load.get();
        }
        Optional<String> result = load.get();
        try {
            result.ifPresent(value -> redis.opsForValue().set(key, value, ttl));
        } catch (RuntimeException ex) {
            log.warn("Redis write unavailable ({})", ex.getClass().getSimpleName());
        }
        return result;
    }
}
