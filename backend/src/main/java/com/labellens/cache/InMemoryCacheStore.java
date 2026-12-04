package com.labellens.cache;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/** Process-local CacheStore; used in tests and as a local fallback. */
public class InMemoryCacheStore implements CacheStore {

    private record Entry(String value, Instant expiresAt) {
        boolean expired() { return Instant.now().isAfter(expiresAt); }
    }

    private final ConcurrentHashMap<String, Entry> data = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicLong> counters = new ConcurrentHashMap<>();

    @Override
    public Optional<String> get(String key) {
        Entry e = data.get(key);
        if (e == null) return Optional.empty();
        if (e.expired()) { data.remove(key, e); return Optional.empty(); }
        return Optional.of(e.value());
    }

    @Override
    public void set(String key, String value, Duration ttl) {
        data.put(key, new Entry(value, Instant.now().plus(ttl)));
    }

    @Override
    public boolean tryLock(String key, String token, Duration ttl) {
        Entry fresh = new Entry(token, Instant.now().plus(ttl));
        Entry winner = data.compute(key, (k, cur) -> cur == null || cur.expired() ? fresh : cur);
        return winner == fresh;
    }

    @Override
    public void unlock(String key, String token) {
        data.computeIfPresent(key, (k, cur) -> cur.value().equals(token) ? null : cur);
    }

    @Override
    public long increment(String key) {
        return counters.computeIfAbsent(key, k -> new AtomicLong()).incrementAndGet();
    }

    @Override
    public boolean available() {
        return true;
    }
}
