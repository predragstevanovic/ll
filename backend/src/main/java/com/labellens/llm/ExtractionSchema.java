package com.labellens.llm;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.labellens.domain.FieldConfidence;
import com.labellens.domain.LabelExtraction;
import com.labellens.domain.NutritionFacts;
import java.util.List;

/**
 * Wire schema for the structured-output extraction call. Numbers use -1 for
 * "not declared" because every field must be present; {@link #toDomain()} maps
 * -1 to null so the rule engine can tell "missing" from "zero".
 */
public record ExtractionSchema(
        @JsonPropertyDescription("true only if the image shows a food, drink or supplement label")
        boolean isFoodLabel,
        @JsonPropertyDescription("product name as printed, or empty string")
        String productName,
        @JsonPropertyDescription("values per 100 g or 100 ml; -1 if not printed")
        Nutrition per100g,
        @JsonPropertyDescription("ingredients in label order, lower case, without percentages")
        List<String> ingredients,
        @JsonPropertyDescription("E-numbers found, normalized like E250, E621; empty if none")
        List<String> additiveCodes,
        Confidence confidence) {

    public record Nutrition(double energyKcal, double fatG, double saturatedFatG, double carbohydrateG,
                            double sugarG, double fiberG, double proteinG, double saltG) {}

    public record Confidence(
            @JsonPropertyDescription("0..1 legibility of the product name") double productName,
            @JsonPropertyDescription("0..1 certainty of the sugar value") double sugar,
            @JsonPropertyDescription("0..1 certainty of the salt value") double salt,
            @JsonPropertyDescription("0..1 certainty of the saturated fat value") double saturatedFat,
            @JsonPropertyDescription("0..1 certainty of the ingredient list") double ingredients) {}

    public LabelExtraction toDomain() {
        Nutrition n = per100g;
        NutritionFacts facts = n == null ? NutritionFacts.empty() : new NutritionFacts(
                orNull(n.energyKcal()), orNull(n.fatG()), orNull(n.saturatedFatG()), orNull(n.carbohydrateG()),
                orNull(n.sugarG()), orNull(n.fiberG()), orNull(n.proteinG()), orNull(n.saltG()));
        Confidence c = confidence == null ? new Confidence(0, 0, 0, 0, 0) : confidence;
        return new LabelExtraction(isFoodLabel, productName, facts, ingredients,
                additiveCodes == null ? List.of() : additiveCodes.stream()
                        .map(s -> s.toUpperCase(java.util.Locale.ROOT).replace(" ", "")).toList(),
                new FieldConfidence(clamp(c.productName()), clamp(c.sugar()), clamp(c.salt()),
                        clamp(c.saturatedFat()), clamp(c.ingredients())));
    }

    private static Double orNull(double v) {
        return v < 0 ? null : v;
    }

    private static double clamp(double v) {
        return Math.max(0, Math.min(1, v));
    }
}
