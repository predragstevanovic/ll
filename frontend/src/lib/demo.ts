import type { RuleProfile, ScanResponse } from "./types";

/**
 * A recorded, clearly-labelled sample used when no backend is connected so the
 * full flow can be explored. The verdict is recomputed locally from the user's
 * current rules — the same thresholds the backend applies.
 */
export function demoScan(rules: RuleProfile): ScanResponse {
  const nutrition = {
    energyKcal: 412, fatG: 9.8, saturatedFatG: 4.6, carbohydrateG: 71, sugarG: 24.5,
    fiberG: 5.1, proteinG: 7.9, saltG: 0.62,
  };
  const ingredients = [
    "whole grain wheat flour", "sugar", "cocoa powder", "glucose syrup", "palm oil",
    "salt", "emulsifier (soy lecithin)", "colour (e150d)", "flavouring",
  ];
  const triggeredRules: ScanResponse["triggeredRules"] = [];
  const check = (id: string, label: string, v: number, max: number) => {
    if (v > max) triggeredRules.push({ ruleId: id, severity: "FAIL", message: `${label} exceeds your limit`, actual: `${v.toFixed(1)} g`, threshold: `${max.toFixed(1)} g/100g` });
    else if (v > max * 0.8) triggeredRules.push({ ruleId: id, severity: "WARN", message: `${label} is close to your limit`, actual: `${v.toFixed(1)} g`, threshold: `${max.toFixed(1)} g/100g` });
  };
  check("MAX_SUGAR", "Sugar", nutrition.sugarG, rules.maxSugarPer100g);
  check("MAX_SALT", "Salt", nutrition.saltG, rules.maxSaltPer100g);
  check("MAX_SAT_FAT", "Saturated fat", nutrition.saturatedFatG, rules.maxSatFatPer100g);
  for (const ex of rules.excludedIngredients) {
    const term = ex.trim().toLowerCase();
    if (term && ingredients.some((i) => containsWord(i, term))) {
      triggeredRules.push({ ruleId: "EXCLUDED_INGREDIENT", severity: "FAIL", message: `Contains excluded ingredient: ${ex}`, actual: ex, threshold: "excluded" });
    }
  }
  if (rules.dietaryTags.includes("GLUTEN_FREE")) {
    triggeredRules.push({ ruleId: "DIETARY_GLUTEN_FREE", severity: "FAIL", message: "Not compatible with GLUTEN_FREE: contains wheat", actual: "wheat", threshold: "GLUTEN_FREE" });
  }
  triggeredRules.push({ ruleId: "MODERATE_ADDITIVE", severity: "PASS", message: "E150D Sulphite Ammonia Caramel — moderate concern", actual: "E150D", threshold: "risk tier MODERATE" });

  const rank = { PASS: 0, WARN: 1, FAIL: 2 } as const;
  const status = triggeredRules.reduce<"PASS" | "WARN" | "FAIL">((s, r) => (rank[r.severity] > rank[s] ? r.severity : s), "PASS");
  const hits = triggeredRules.filter((r) => r.severity !== "PASS");

  return {
    scanId: "demo-" + rules.ruleVersion,
    state: "COMPLETE",
    productName: "Choco Crunch Cereal",
    nutrition,
    ingredients,
    confidence: { productName: 0.98, sugar: 0.96, salt: 0.93, saturatedFat: 0.94, ingredients: 0.91 },
    hitlVerified: false,
    status,
    triggeredRules,
    additives: [
      { code: "E150D", canonicalName: "Sulphite Ammonia Caramel", riskTier: "MODERATE", summary: "Class IV caramel colour; can contain 4-methylimidazole (4-MEI) formed during manufacture.", sourceCitation: "EFSA Journal 2011;9(3):2004" },
      { code: "E322", canonicalName: "Lecithins", riskTier: "LOW", summary: "Emulsifier, usually from soy or sunflower. Soy-derived lecithin is relevant for soy allergy.", sourceCitation: "EFSA Journal 2017;15(4):4742" },
    ],
    explanation: hits.length === 0
      ? "Every hard rule passes for this cereal. It contains a Class IV caramel colour (E150D), which EFSA has reviewed for 4-MEI traces, and soy lecithin, which matters only if you avoid soy."
      : `This cereal is ${status === "FAIL" ? "outside" : "near"} your rules: ${hits.map((h) => `${h.message.toLowerCase()} (${h.actual} vs ${h.threshold})`).join("; ")}. Sugar appears second in the ingredient list and again as glucose syrup. The caramel colour E150D is a moderate-concern additive; the soy lecithin matters only if you avoid soy.`,
    trace: {
      route: "FAST_PATH",
      routeReason: "simple label",
      modelId: "claude-haiku-5-5",
      cacheStatus: "MISS",
      ruleVersion: rules.ruleVersion,
      promptVersion: "p1",
      imageHash: "dh:c3e1f0b89a4d2e17",
      itemHash: "9f2c4b1e7a08d3c5b6e4f1a2d9c8b7e6f5a4d3c2b1e0f9a8d7c6b5a4e3f2d1c0",
      cacheMs: 4,
      llmMs: 2140,
      dbMs: 38,
      totalMs: 2236,
      promptTokens: 2380,
      completionTokens: 412,
      costUsd: 0.000444,
      steps: [
        { name: "GUARDRAIL", outcome: "OK image/jpeg", ms: 2 },
        { name: "L2_EXTRACT", outcome: "MISS", ms: 3 },
        { name: "VISION_EXTRACTION", outcome: "claude-haiku-5-5", ms: 1720 },
        { name: "HYBRID_RAG", outcome: "2 additive matches", ms: 38 },
        { name: "RULE_ENGINE", outcome: `${status} · ${triggeredRules.length} rules`, ms: 1 },
        { name: "SYNTHESIS", outcome: "FAST_PATH · claude-haiku-5-5", ms: 420 },
        { name: "L2_VERDICT", outcome: "MISS", ms: 1 },
      ],
    },
  };
}

/** Whole-word match, same semantics as the backend rule engine ("egg" ≠ "eggplant"). */
function containsWord(haystack: string, term: string): boolean {
  let from = 0;
  const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (;;) {
    const i = haystack.indexOf(term, from);
    if (i < 0) return false;
    if (!isWordChar(haystack[i - 1]) && !isWordChar(haystack[i + term.length])) return true;
    from = i + 1;
  }
}
