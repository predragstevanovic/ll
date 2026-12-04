package com.labellens.cache;

import java.time.Duration;
import java.util.Optional;

/** L2 key/value port. Implementations must never throw on infrastructure failure. */
public interface CacheStore {
    Optional<String> get(String key);

    void set(String key, String value, Duration ttl);

    /** {@code SET key token NX PX ttl}. Returns true if this caller now owns the lock. */
    boolean tryLock(String key, String token, Duration ttl);

    void unlock(String key, String token);

    long increment(String key);

    boolean available();
}
