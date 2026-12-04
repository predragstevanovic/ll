import type { NutritionFacts } from "./types";

export type Band = "LOW" | "MEDIUM" | "HIGH";

/** UK FSA front-of-pack bands for foods, per 100 g. */
const BANDS = {
  fatG: { label: "Fat", low: 3, high: 17.5 },
  saturatedFatG: { label: "Saturates", low: 1.5, high: 5 },
  sugarG: { label: "Sugars", low: 5, high: 22.5 },
  saltG: { label: "Salt", low: 0.3, high: 1.5 },
} as const;

export function trafficLights(n: NutritionFacts) {
  return (Object.keys(BANDS) as (keyof typeof BANDS)[]).map((key) => {
    const v = n[key];
    const b = BANDS[key];
    const band: Band | null = v == null ? null : v <= b.low ? "LOW" : v > b.high ? "HIGH" : "MEDIUM";
    return { key, label: b.label, value: v, band };
  });
}

/** 1 teaspoon of sugar ≈ 4 g. */
export const teaspoons = (sugarG: number) => sugarG / 4;
