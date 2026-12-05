import { evaluate, findECodes, ruleSummary, splitIngredients } from "./engine";
import type { NutritionFacts, RuleProfile, ScanResponse } from "./types";

export interface ManualEntry {
  name: string;
  nutrition: NutritionFacts;
  ingredientsText: string;
  /** When known (product not found by barcode): the label is offered to the community base. */
  barcode?: string;
  /** A question asked while entering the label; the AI answer is kept as the label's note. */
  note?: { q: string; a: string | null; failed?: boolean };
}

/** Values typed from the pack by the user: no camera, no model, still a deterministic verdict. */
export function manualToScan(e: ManualEntry, rules: RuleProfile): ScanResponse {
  const ingredients = splitIngredients(e.ingredientsText);
  const v = evaluate(rules, { nutrition: e.nutrition, ingredients, additiveCodes: findECodes(e.ingredientsText) });
  const name = e.name.trim() || "Your product";
  return {
    scanId: `manual-${Date.now().toString(36)}`,
    state: "COMPLETE",
    productName: name,
    nutrition: e.nutrition,
    ingredients,
    confidence: { productName: 1, sugar: 1, salt: 1, saturatedFat: 1, ingredients: 1 },
    hitlVerified: true,
    status: v.status,
    triggeredRules: v.triggeredRules,
    additives: v.additives,
    explanation: ruleSummary(name, v.status, v.triggeredRules),
    trace: {
      route: "MANUAL_ENTRY", routeReason: "values typed by you", modelId: "none", cacheStatus: "MISS",
      ruleVersion: rules.ruleVersion, promptVersion: "-", imageHash: null, itemHash: null,
      cacheMs: 0, llmMs: 0, dbMs: 0, totalMs: 1, promptTokens: 0, completionTokens: 0, costUsd: 0,
      steps: [
        { name: "VISION_EXTRACTION", outcome: "skipped · typed by you", ms: 0 },
        { name: "HYBRID_RAG", outcome: `${v.additives.length} additive matches`, ms: 0 },
        { name: "RULE_ENGINE", outcome: `${v.status} · ${v.triggeredRules.length} rules`, ms: 1 },
        { name: "SYNTHESIS", outcome: "rule summary · $0", ms: 0 },
      ],
    },
  };
}
