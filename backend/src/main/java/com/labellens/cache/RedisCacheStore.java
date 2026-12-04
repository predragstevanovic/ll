package com.labellens.cache;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;

/**
 * Redis-backed L2. Every call degrades to "miss" / "lock granted" on failure,
 * so a Redis restart slows scans down but never breaks them.
 */
public class RedisCacheStore implements CacheStore {

    private static final Logger log = LoggerFactory.getLogger(RedisCacheStore.class);

    private static final DefaultRedisScript<Long> UNLOCK = new DefaultRedisScript<>(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
            Long.class);

    private final StringRedisTemplate redis;

    public RedisCacheStore(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public Optional<String> get(String key) {
        try {
            return Optional.ofNullable(redis.opsForValue().get(key));
        } catch (RuntimeException e) {
            log.warn("Redis GET failed, treating as miss: {}", e.getMessage());
            return Optional.empty();
        }
    }

    @Override
    public void set(String key, String value, Duration ttl) {
        try {
            redis.opsForValue().set(key, value, ttl);
        } catch (RuntimeException e) {
            log.warn("Redis SET failed, continuing without L2: {}", e.getMessage());
        }
    }

    @Override
    public boolean tryLock(String key, String token, Duration ttl) {
        try {
            return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(key, token, ttl));
        } catch (RuntimeException e) {
            log.warn("Redis lock failed, proceeding without distributed lock: {}", e.getMessage());
            return true;
        }
    }

    @Override
    public void unlock(String key, String token) {
        try {
            redis.execute(UNLOCK, List.of(key), token);
        } catch (RuntimeException e) {
            log.warn("Redis unlock failed (lock will expire via TTL): {}", e.getMessage());
        }
    }

    @Override
    public long increment(String key) {
        try {
            Long v = redis.opsForValue().increment(key);
            return v == null ? 0 : v;
        } catch (RuntimeException e) {
            return 0;
        }
    }

    @Override
    public boolean available() {
        try {
            var factory = redis.getConnectionFactory();
            if (factory == null) return false;
            try (var conn = factory.getConnection()) {
                return "PONG".equalsIgnoreCase(conn.ping());
            }
        } catch (RuntimeException e) {
            return false;
        }
    }
}
