package com.labellens.domain;

/** OCR confidence per field the rule engine depends on, 0.0 – 1.0. */
public record FieldConfidence(
        double productName,
        double sugar,
        double salt,
        double saturatedFat,
        double ingredients) {

    public double min() {
        return Math.min(Math.min(Math.min(sugar, salt), saturatedFat), ingredients);
    }
}
