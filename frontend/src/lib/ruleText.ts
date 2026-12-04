import { ADDITIVES } from "./additives";
import { hasKey, type T } from "./i18n";
import type { ScanView, Status, TriggeredRule } from "./types";

/**
 * Localised text for a fired rule. Works for rules from the device engine and
 * from the backend: both use the same rule ids. Unknown ids fall back to the
 * engine's English message.
 */
export function ruleText(r: TriggeredRule, t: T): string {
  const id = r.ruleId;
  if (id === "MAX_SUGAR" || id === "MAX_SALT" || id === "MAX_SAT_FAT" || id === "MAX_FAT") {
    const n = t(`nut.${id}`);
    if (r.actual === "n/a") return t("rule.missing", { n });
    return t(r.severity === "FAIL" ? "rule.exceeds" : "rule.close", { n });
  }
  if (id === "EXCLUDED_INGREDIENT") return t("rule.excluded", { x: r.actual });
  if (id === "ALLERGEN" || id === "ALLERGEN_TRACES") {
    const key = `allergen.${r.actual}`;
    const x = hasKey(key) ? t(key).toLowerCase() : r.actual;
    return t(id === "ALLERGEN" ? "rule.allergen" : "rule.traces", { x });
  }
  if (id.startsWith("DIETARY_")) {
    const key = `diet.${id.slice(8)}`;
    return t("rule.diet", { d: hasKey(key) ? t(key).toLowerCase() : id.slice(8), x: r.actual });
  }
  if (id === "ULTRA_PROCESSED") return t("rule.upf");
  if (id === "NUTRI_SCORE") return t("rule.nutri", { g: r.actual, m: r.threshold });
  if (id.startsWith("AVOID_")) {
    const key = `avoid.${id.slice(6)}`;
    return t("rule.avoid", { x: r.actual, c: hasKey(key) ? t(key).toLowerCase() : id.slice(6) });
  }
  if (id === "HIGH_RISK_ADDITIVE" || id === "MODERATE_ADDITIVE") {
    const a = ADDITIVES[r.actual.toUpperCase()];
    const x = a ? `${a.code} ${a.canonicalName}` : r.actual;
    return t(id === "HIGH_RISK_ADDITIVE" ? "rule.additiveHigh" : "rule.additiveModerate", { x });
  }
  return r.message;
}

const isGrams = (s: string) => /^\d+(\.\d+)?\s*g$/.test(s.trim());

/** Plain-language verdict built only from the fired rules: deterministic, localised, no model. */
export function summarize(scan: ScanView, t: T): string {
  const status: Status = scan.status ?? "WARN";
  const name = scan.productName || t("v.unnamed");
  const hits = scan.triggeredRules.filter((r) => r.severity !== "PASS");
  const head =
    status === "WARN"
      ? t("sum.WARN", { name, k: hits.length === 1 ? t("sum.WARN.one") : t("sum.WARN.many", { n: hits.length }) })
      : t(`sum.${status}`, { name });
  const body = hits
    .map((h) => {
      const text = ruleText(h, t);
      return isGrams(h.actual) ? `${text} (${t("sum.vs", { a: h.actual, b: h.threshold })})` : text;
    })
    .join(". ");
  const extra: string[] = [];
  if (scan.product?.nova === 4) extra.push(t("sum.upf"));
  if (scan.product?.nutriscore) extra.push(t("sum.nutri", { g: scan.product.nutriscore.toUpperCase() }));
  return [head, body && body + ".", ...extra].filter(Boolean).join(" ");
}
