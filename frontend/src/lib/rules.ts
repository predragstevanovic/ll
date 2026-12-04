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
  maxFatPer100g: null,
  avoid: [],
  maxNutriScore: null,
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

/** Ingredient groups a person avoids for taste, faith, health or pregnancy. */
export const AVOID = ["spicy", "pork", "alcohol", "caffeine", "sweeteners", "palm-oil", "msg"] as const;

/** Fields a preset owns: picking a preset resets them, so presets don't pile up. */
const PRESET_BASE: Partial<RuleProfile> = { avoidUltraProcessed: false, maxFatPer100g: null, avoid: [], maxNutriScore: null };

/** One-tap starting points. Based on UK FSA "low / high" per-100 g bands; not medical advice. */
const RAW_PRESETS: { id: string; patch: Partial<RuleProfile> }[] = [
  { id: "balanced", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5 } },
  { id: "heart", patch: { maxSugarPer100g: 15, maxSaltPer100g: 0.6, maxSatFatPer100g: 1.5, maxFatPer100g: 17.5, avoid: ["palm-oil"] } },
  { id: "low-fat", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 1.5, maxFatPer100g: 3 } },
  { id: "low-sugar", patch: { maxSugarPer100g: 5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, avoid: [] } },
  { id: "blood-pressure", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 0.3, maxSatFatPer100g: 5, avoid: ["msg"] } },
  { id: "no-spicy", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, avoid: ["spicy"] } },
  { id: "stomach", patch: { maxSugarPer100g: 15, maxSaltPer100g: 1.2, maxSatFatPer100g: 5, maxFatPer100g: 10, avoid: ["spicy", "caffeine", "alcohol"] } },
  { id: "weight", patch: { maxSugarPer100g: 5, maxSaltPer100g: 1.5, maxSatFatPer100g: 3, maxFatPer100g: 10, avoidUltraProcessed: true } },
  { id: "pregnancy", patch: { maxSugarPer100g: 15, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, avoid: ["alcohol", "caffeine", "sweeteners"] } },
  { id: "kids", patch: { maxSugarPer100g: 10, maxSaltPer100g: 0.6, maxSatFatPer100g: 5, avoidUltraProcessed: true, avoid: ["caffeine", "sweeteners", "spicy"] } },
  { id: "halal", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, avoid: ["pork", "alcohol"] } },
  // National front-of-pack guidelines (per 100 g). Suggested by the country picker.
  { id: "uk-fsa", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, maxFatPer100g: 17.5 } },
  { id: "us-fda", patch: { maxSugarPer100g: 10, maxSaltPer100g: 1.15, maxSatFatPer100g: 4, maxFatPer100g: 15.6 } },
  { id: "nutri-score", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, maxNutriScore: "b" } },
  { id: "warning-labels", patch: { maxSugarPer100g: 10, maxSaltPer100g: 1, maxSatFatPer100g: 4 } },
  { id: "clean", patch: { maxSugarPer100g: 22.5, maxSaltPer100g: 1.5, maxSatFatPer100g: 5, avoidUltraProcessed: true, avoid: ["sweeteners", "palm-oil", "msg"] } },
];
export const PRESETS = RAW_PRESETS.map((p) => ({ ...p, patch: { ...PRESET_BASE, ...p.patch } }));

/** True when the current rules are exactly what the preset sets. */
export function presetActive(p: (typeof PRESETS)[number], r: RuleProfile): boolean {
  return Object.entries(p.patch).every(([k, v]) => {
    const cur = r[k as keyof RuleProfile];
    return Array.isArray(v) ? Array.isArray(cur) && [...cur].sort().join() === [...v].sort().join() : cur === v;
  });
}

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
    r.maxFatPer100g == null ? "" : r.maxFatPer100g.toFixed(2),
    [...(r.avoid ?? [])].sort().join(","),
    r.maxNutriScore ?? "",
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
