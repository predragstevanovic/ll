package com.labellens.cache;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;

/**
 * Cache-aside with stampede protection on two levels:
 * <ol>
 *   <li>in-process: concurrent identical requests share one {@link CompletableFuture};</li>
 *   <li>cross-instance: a Redis {@code SET NX PX} lock; losers poll for the winner's value.</li>
 * </ol>
 */
@Component
public class SingleFlightCache {

    public static final Duration LOCK_TTL = Duration.ofSeconds(15);
    private static final Duration POLL_INTERVAL = Duration.ofMillis(100);

    public record Result<T>(T value, boolean hit) {}

    private final CacheStore store;
    private final ConcurrentHashMap<String, CompletableFuture<Result<String>>> inFlight = new ConcurrentHashMap<>();

    public SingleFlightCache(CacheStore store) {
        this.store = store;
    }

    public <T> Result<T> getOrCompute(String key, Duration ttl,
                                      Function<String, T> decode, Function<T, String> encode,
                                      Supplier<T> compute) {
        Optional<String> cached = store.get(key);
        if (cached.isPresent()) {
            return new Result<>(decode.apply(cached.get()), true);
        }

        CompletableFuture<Result<String>> mine = new CompletableFuture<>();
        CompletableFuture<Result<String>> existing = inFlight.putIfAbsent(key, mine);
        if (existing != null) {
            Result<String> shared = join(existing);
            return new Result<>(decode.apply(shared.value()), true);
        }

        try {
            Result<String> r = computeWithDistributedLock(key, ttl, encode, compute);
            mine.complete(r);
            return new Result<>(decode.apply(r.value()), r.hit());
        } catch (RuntimeException e) {
            mine.completeExceptionally(e);
            throw e;
        } finally {
            inFlight.remove(key, mine);
        }
    }

    private <T> Result<String> computeWithDistributedLock(String key, Duration ttl,
                                                          Function<T, String> encode, Supplier<T> compute) {
        String lockKey = "lock:" + key;
        String token = UUID.randomUUID().toString();

        if (!store.tryLock(lockKey, token, LOCK_TTL)) {
            long deadline = System.nanoTime() + LOCK_TTL.toNanos();
            while (System.nanoTime() < deadline) {
                sleep();
                Optional<String> v = store.get(key);
                if (v.isPresent()) return new Result<>(v.get(), true);
            }
            // Winner died or timed out: compute ourselves rather than fail the user.
        }
        try {
            String encoded = encode.apply(compute.get());
            store.set(key, encoded, ttl);
            return new Result<>(encoded, false);
        } finally {
            store.unlock(lockKey, token);
        }
    }

    private static Result<String> join(CompletableFuture<Result<String>> f) {
        try {
            return f.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException re) throw re;
            throw e;
        }
    }

    private static void sleep() {
        try {
            Thread.sleep(POLL_INTERVAL);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for single-flight winner", e);
        }
    }
}
