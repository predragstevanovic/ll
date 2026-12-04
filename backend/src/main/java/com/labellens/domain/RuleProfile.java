package com.labellens.domain;

import java.util.List;

/** The user's deterministic dietary rules. {@code ruleVersion} keys the verdict cache. */
public record RuleProfile(
        int ruleVersion,
        double maxSugarPer100g,
        double maxSaltPer100g,
        double maxSatFatPer100g,
        List<String> excludedIngredients,
        List<String> dietaryTags) {

    public RuleProfile {
        excludedIngredients = excludedIngredients == null ? List.of() : List.copyOf(excludedIngredients);
        dietaryTags = dietaryTags == null ? List.of() : List.copyOf(dietaryTags);
    }

    public static RuleProfile defaults() {
        return new RuleProfile(1, 10.0, 1.5, 5.0, List.of(), List.of());
    }
}
