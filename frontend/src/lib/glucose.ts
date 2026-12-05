import type { NutritionFacts } from "./types";

/**
 * A rough blood-glucose response for one portion, for a healthy adult.
 * Glycaemic index is estimated from the label (sugar share, fibre, protein, fat);
 * glycaemic load = GI × available carbs / 100. The curve rises with the load and
 * is delayed and flattened by fat, protein and fibre; drinks peak sooner. It is an
 * illustration, not a measurement and not medical advice.
 */
export interface GlucoseCurve {
  portionG: number;
  carbsG: number;
  gi: number;
  gl: number;
  band: "low" | "medium" | "high";
  peak: number;     // mmol/L above baseline
  peakMin: number;
  points: { min: number; mmol: number }[];
}

export const BASELINE = 5.0;
export const MINUTES = 180;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function glucoseCurve(n: NutritionFacts, portionG: number, drink = false): GlucoseCurve | null {
  if (n.carbohydrateG == null) return null;
  const k = portionG / 100;
  const fiber100 = n.fiberG ?? 0;
  const avail100 = Math.max(0, n.carbohydrateG - fiber100);
  const carbsG = avail100 * k;
  const sugarShare = avail100 > 0 ? clamp((n.sugarG ?? 0) / avail100, 0, 1) : 0;
  // Refined starch ~75, table sugar ~65 (half fructose); fibre, protein and fat slow absorption.
  const gi = Math.round(clamp(75 - 10 * sugarShare - 2.5 * fiber100 - 0.45 * (n.proteinG ?? 0) - 0.45 * (n.fatG ?? 0) + (drink ? 5 : 0), 25, 95));
  const gl = Math.round((gi * carbsG) / 100 * 10) / 10;
  const band = gl < 10 ? "low" : gl < 20 ? "medium" : "high";
  // ~50 g of glucose raises a healthy adult by ~3.5 mmol/L; the rise flattens for very large loads.
  const peak = Math.round(3.6 * (1 - Math.exp(-gl / 40)) * 1.25 * 100) / 100;
  const slow = (n.fatG ?? 0) * k * 0.6 + (n.proteinG ?? 0) * k * 0.4 + fiber100 * k * 1.5;
  const peakMin = Math.round(clamp((drink ? 25 : 35) + slow - (gi - 60) * 0.25, 20, 80));
  const dip = gi >= 65 && gl >= 15 ? 0.22 * peak : 0; // fast spike, then a dip below baseline
  const points: { min: number; mmol: number }[] = [];
  for (let m = 0; m <= MINUTES; m += 3) {
    const x = m / peakMin;
    const rise = peak * Math.pow(x, 2) * Math.exp(2 * (1 - x));
    const under = dip * Math.exp(-Math.pow((m - peakMin * 2.6) / (peakMin * 0.7), 2));
    points.push({ min: m, mmol: Math.round((BASELINE + rise - under) * 100) / 100 });
  }
  return { portionG, carbsG: Math.round(carbsG * 10) / 10, gi, gl, band, peak, peakMin, points };
}
