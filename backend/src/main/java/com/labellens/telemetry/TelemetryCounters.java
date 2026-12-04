package com.labellens.telemetry;

import com.labellens.cache.CacheStore;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** Cheap global counters in Redis for the live telemetry panel. */
@Component
public class TelemetryCounters {

    static final List<String> KEYS = List.of(
            "scans", "cache:HIT_EXTRACT", "cache:HIT_VERDICT", "cache:MISS",
            "route:L2_CACHE_HIT", "route:FAST_PATH", "route:REASONING_PATH", "hitl:pending", "hitl:confirmed");

    private final CacheStore store;

    public TelemetryCounters(CacheStore store) {
        this.store = store;
    }

    public void hit(String name) {
        store.increment("metrics:" + name);
    }

    public Map<String, Long> snapshot() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (String k : KEYS) {
            out.put(k, store.get("metrics:" + k).map(Long::parseLong).orElse(0L));
        }
        return out;
    }

    public boolean redisUp() {
        return store.available();
    }
}
