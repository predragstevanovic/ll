import type { RuleProfile } from "./types";

export const DIETARY_TAGS = ["VEGAN", "VEGETARIAN", "GLUTEN_FREE", "LACTOSE_FREE"] as const;

export const DEFAULT_RULES: RuleProfile = {
  ruleVersion: 0,
  maxSugarPer100g: 10,
  maxSaltPer100g: 1.5,
  maxSatFatPer100g: 5,
  excludedIngredients: [],
  dietaryTags: [],
  allergens: [],
  avoidUltraProcessed: false,
};

/** Old stored profiles may predate newer fields. */
export function normalizeRules(r: Partial<RuleProfile>): RuleProfile {
  return withVersion({ ...DEFAULT_RULES, ...r });
}

export const ALLERGENS = [
  { id: "gluten", label: "Gluten" },
  { id: "milk", label: "Milk" },
  { id: "eggs", label: "Eggs" },
  { id: "nuts", label: "Tree nuts" },
  { id: "peanuts", label: "Peanuts" },
  { id: "soybeans", label: "Soy" },
  { id: "fish", label: "Fish" },
  { id: "crustaceans", label: "Crustaceans" },
  { id: "molluscs", label: "Molluscs" },
  { id: "sesame-seeds", label: "Sesame" },
  { id: "celery", label: "Celery" },
  { id: "mustard", label: "Mustard" },
  { id: "lupin", label: "Lupin" },
  { id: "sulphur-dioxide-and-sulphites", label: "Sulphites" },
] as const;

/** One-tap starting points. Based on UK FSA "low / high" per-100 g bands; not medical advice. */
export const PRESETS: { id: string; label: string; hint: string; patch: Partial<RuleProfile> }[] = [
  { id: "balanced", label: "Balanced", hint: "Avoid anything rated HIGH", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5 } },
  { id: "low-sugar", label: "Low sugar", hint: "Diabetes-friendly sugar limit", patch: { maxSugarPer100g: 5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5 } },
  { id: "heart", label: "Heart", hint: "Low saturated fat and salt", patch: { maxSugarPer100g: 15, maxSaltPer100g: 0.6, maxSatFatPer100g: 1.5 } },
  { id: "blood-pressure", label: "Low salt", hint: "For blood pressure", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 0.3, maxSatFatPer100g: 5 } },
  { id: "kids", label: "Kids", hint: "Low sugar, low salt, no ultra-processed", patch: { maxSugarPer100g: 10, maxSaltPer100g: 0.6, maxSatFatPer100g: 5, avoidUltraProcessed: true } },
];

/**
 * Content fingerprint used as the client-side rule version: changing any rule
 * produces a new version, so L1 keys for the old rules are bypassed automatically.
 */
export function ruleFingerprint(r: RuleProfile): number {
  const canonical = [
    r.maxSugarPer100g.toFixed(2),
    r.maxSaltPer100g.toFixed(2),
    r.maxSatFatPer100g.toFixed(2),
    [...r.excludedIngredients].map((s) => s.trim().toLowerCase()).sort().join(","),
    [...r.dietaryTags].sort().join(","),
    [...(r.allergens ?? [])].sort().join(","),
    r.avoidUltraProcessed ? "upf" : "",
  ].join("|");
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function withVersion(r: RuleProfile): RuleProfile {
  return { ...r, ruleVersion: ruleFingerprint(r) };
}
