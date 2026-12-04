package com.labellens.domain;

/**
 * Per-100g nutrition values. {@code null} means "not declared on the label",
 * which is different from zero.
 */
public record NutritionFacts(
        Double energyKcal,
        Double fatG,
        Double saturatedFatG,
        Double carbohydrateG,
        Double sugarG,
        Double fiberG,
        Double proteinG,
        Double saltG) {

    public static NutritionFacts empty() {
        return new NutritionFacts(null, null, null, null, null, null, null, null);
    }
}
