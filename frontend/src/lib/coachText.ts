import type { T } from "./i18n";
import type { RuleProfile } from "./types";

/** One line describing assigned rules: limits that matter, allergens, avoided groups. */
export function ruleSummaryShort(r: Partial<RuleProfile>, t: T): string {
  const parts = [
    r.maxSugarPer100g != null && `${t("wk.sugar")} ≤ ${r.maxSugarPer100g} g`,
    r.maxSaltPer100g != null && `${t("wk.salt")} ≤ ${r.maxSaltPer100g} g`,
    r.maxSatFatPer100g != null && `${t("wk.satFat")} ≤ ${r.maxSatFatPer100g} g`,
    r.allergens?.length && r.allergens.join(", "),
    r.avoid?.length && r.avoid.join(", "),
    r.excludedIngredients?.length && r.excludedIngredients.slice(0, 4).join(", "),
  ].filter(Boolean);
  return parts.join(" · ");
}
