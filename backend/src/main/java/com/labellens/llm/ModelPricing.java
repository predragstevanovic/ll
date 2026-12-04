package com.labellens.llm;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;

/** USD per million tokens (input, output). Used for FinOps estimates only. */
public final class ModelPricing {

    private record Price(double input, double output) {}

    private static final Map<String, Price> PRICES = Map.of(
            "claude-haiku-5-5", new Price(0.10, 0.50),
            "claude-sonnet-5-5", new Price(2.00, 10.00),
            "claude-opus-5-5", new Price(4.00, 20.00));

    private ModelPricing() {}

    public static BigDecimal estimateUsd(String modelId, long promptTokens, long completionTokens) {
        Price p = PRICES.getOrDefault(modelId, new Price(0, 0));
        double usd = (promptTokens * p.input() + completionTokens * p.output()) / 1_000_000d;
        return BigDecimal.valueOf(usd).setScale(6, RoundingMode.HALF_UP);
    }
}
