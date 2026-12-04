package com.labellens.api;

import com.labellens.domain.AdditiveInfo;
import com.labellens.domain.FieldConfidence;
import com.labellens.domain.NutritionFacts;
import com.labellens.domain.Status;
import com.labellens.domain.TriggeredRule;
import java.math.BigDecimal;
import java.util.List;

public record ScanResponse(
        String scanId,
        State state,
        String productName,
        NutritionFacts nutrition,
        List<String> ingredients,
        FieldConfidence confidence,
        boolean hitlVerified,
        Status status,
        List<TriggeredRule> triggeredRules,
        List<AdditiveInfo> additives,
        String explanation,
        Trace trace) {

    public enum State { COMPLETE, PENDING_VERIFICATION }

    public record Trace(
            String route,
            String routeReason,
            String modelId,
            String cacheStatus,
            int ruleVersion,
            String promptVersion,
            String imageHash,
            String itemHash,
            long cacheMs,
            long llmMs,
            long dbMs,
            long totalMs,
            long promptTokens,
            long completionTokens,
            BigDecimal costUsd,
            List<Step> steps) {}

    public record Step(String name, String outcome, long ms) {}
}
