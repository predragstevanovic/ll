import type { NutritionFacts, ScanView } from "./types";

export type Grade = "a" | "b" | "c" | "d" | "e";

/** Points: how many thresholds the value is strictly above. */
const pts = (v: number, steps: number[]) => steps.filter((s) => v > s).length;

const ENERGY_KJ = Array.from({ length: 10 }, (_, i) => 335 * (i + 1));
const SUGAR = [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51];
const SAT_FAT = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SALT = Array.from({ length: 20 }, (_, i) => Math.round(0.2 * (i + 1) * 10) / 10);
const PROTEIN = [2.4, 4.8, 7.2, 9.6, 12, 14, 17];
const FIBER = [3.0, 4.1, 5.2, 6.3, 7.4];

/**
 * Nutri-Score (2023 algorithm, general foods) from the per-100 g label values.
 * Without the fruit/vegetable share and the category (drinks, cheese, fats) it is an estimate,
 * so it is used only when Open Food Facts has no official grade.
 */
export function estimateNutriScore(n: NutritionFacts): Grade | null {
  if (n.energyKcal == null || n.sugarG == null || n.saturatedFatG == null || n.saltG == null) return null;
  const neg = pts(n.energyKcal * 4.184, ENERGY_KJ) + pts(n.sugarG, SUGAR) + pts(n.saturatedFatG, SAT_FAT) + pts(n.saltG, SALT);
  const protein = pts(n.proteinG ?? 0, PROTEIN);
  const fiber = pts(n.fiberG ?? 0, FIBER);
  const score = neg - fiber - (neg >= 11 ? 0 : protein);
  return score <= 0 ? "a" : score <= 2 ? "b" : score <= 10 ? "c" : score <= 18 ? "d" : "e";
}

/** The official grade when there is one, otherwise our estimate from the label. */
export function gradeOf(scan: Pick<ScanView, "product" | "nutrition">): { grade: Grade; estimated: boolean } | null {
  const official = scan.product?.nutriscore;
  if (official) return { grade: official, estimated: false };
  const est = scan.nutrition ? estimateNutriScore(scan.nutrition) : null;
  return est ? { grade: est, estimated: true } : null;
}
