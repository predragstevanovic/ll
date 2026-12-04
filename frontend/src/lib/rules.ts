import type { RuleProfile } from "./types";

export const DIETARY_TAGS = ["VEGAN", "VEGETARIAN", "GLUTEN_FREE", "LACTOSE_FREE"] as const;

export const DEFAULT_RULES: RuleProfile = {
  ruleVersion: 0,
  maxSugarPer100g: 10,
  maxSaltPer100g: 1.5,
  maxSatFatPer100g: 5,
  excludedIngredients: [],
  dietaryTags: [],
};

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
