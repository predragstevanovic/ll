package com.labellens.telemetry;

import com.labellens.api.ScanResponse;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Off the request path: persists scans and FinOps / lineage telemetry. A paused
 * Supabase instance must never fail a scan, so every failure is logged and dropped.
 */
@Component
public class AuditRecorder {

    private static final Logger log = LoggerFactory.getLogger(AuditRecorder.class);

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public AuditRecorder(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Async
    public void record(ScanResponse scan, UUID userId, boolean authenticated) {
        UUID scanId = UUID.fromString(scan.scanId());
        ScanResponse.Trace t = scan.trace();
        try {
            if (authenticated) {
                jdbc.sql("""
                        insert into label_scans (id, user_id, canonical_item_hash, product_name, extracted_nutrition,
                            extracted_ingredients, ocr_confidence, hitl_verified, deterministic_status,
                            triggered_rules, ai_explanation, rule_version)
                        values (:id, :user, :hash, :name, cast(:nutrition as jsonb), :ingredients, :conf, :hitl,
                            :status, cast(:rules as jsonb), :explanation, :rv)
                        on conflict (id) do nothing
                        """)
                        .param("id", scanId)
                        .param("user", userId)
                        .param("hash", t.itemHash())
                        .param("name", scan.productName())
                        .param("nutrition", json.writeValueAsString(scan.nutrition()))
                        .param("ingredients", scan.ingredients().toArray(String[]::new))
                        .param("conf", scan.confidence().min())
                        .param("hitl", scan.hitlVerified())
                        .param("status", scan.status().name())
                        .param("rules", json.writeValueAsString(scan.triggeredRules()))
                        .param("explanation", scan.explanation())
                        .param("rv", t.ruleVersion())
                        .update();
            }
            jdbc.sql("""
                    insert into ai_audit_logs (scan_id, user_id, route_taken, model_id, prompt_version, rule_version,
                        cache_status, latency_ms, cache_ms, llm_ms, db_ms, prompt_tokens, completion_tokens,
                        estimated_cost_usd)
                    values (:scan, :user, :route, :model, :pv, :rv, :cache, :total, :cacheMs, :llmMs, :dbMs,
                        :pt, :ct, :cost)
                    """)
                    .param("scan", authenticated ? scanId : null)
                    .param("user", userId)
                    .param("route", t.route())
                    .param("model", t.modelId())
                    .param("pv", t.promptVersion())
                    .param("rv", t.ruleVersion())
                    .param("cache", t.cacheStatus())
                    .param("total", (int) t.totalMs())
                    .param("cacheMs", (int) t.cacheMs())
                    .param("llmMs", (int) t.llmMs())
                    .param("dbMs", (int) t.dbMs())
                    .param("pt", (int) t.promptTokens())
                    .param("ct", (int) t.completionTokens())
                    .param("cost", t.costUsd())
                    .update();
        } catch (RuntimeException e) {
            log.warn("Audit persist skipped for scan {}: {}", scan.scanId(), e.getMessage());
        }
    }

    /** Thumbs up/down on the most recent audit row for this scan (guest scans have no scan_id link). */
    public boolean feedback(UUID scanId, UUID userId, int value, String note) {
        try {
            return jdbc.sql("""
                    update ai_audit_logs set user_feedback = :v, feedback_note = :note
                    where scan_id = :scan and user_id = :user
                    """)
                    .param("v", (short) value)
                    .param("note", note)
                    .param("scan", scanId)
                    .param("user", userId)
                    .update() > 0;
        } catch (RuntimeException e) {
            log.warn("Feedback not stored: {}", e.getMessage());
            return false;
        }
    }
}
