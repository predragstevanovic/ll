package com.labellens.domain;

import java.util.List;

/** Structured, validated result of the vision extraction step. */
public record LabelExtraction(
        boolean foodLabel,
        String productName,
        NutritionFacts per100g,
        List<String> ingredients,
        List<String> additiveCodes,
        FieldConfidence confidence) {

    public LabelExtraction {
        ingredients = ingredients == null ? List.of() : List.copyOf(ingredients);
        additiveCodes = additiveCodes == null ? List.of() : List.copyOf(additiveCodes);
        per100g = per100g == null ? NutritionFacts.empty() : per100g;
    }

    public LabelExtraction withNutrition(NutritionFacts corrected, FieldConfidence verified) {
        return new LabelExtraction(foodLabel, productName, corrected, ingredients, additiveCodes, verified);
    }
}
