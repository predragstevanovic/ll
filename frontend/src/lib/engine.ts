import { ADDITIVES } from "./additives";
import { ALLERGENS } from "./rules";
import type { AdditiveInfo, NutritionFacts, RuleProfile, Status, TriggeredRule } from "./types";

/**
 * Client port of com.labellens.domain.DeterministicRuleEngine, extended with
 * allergens and ultra-processing. Pure: same input, same verdict, no network.
 */
export interface EngineInput {
  nutrition: NutritionFacts;
  ingredients: string[];
  additiveCodes: string[];
  /** Declared allergens / "may contain" traces (Open Food Facts ids). */
  allergens?: string[];
  traces?: string[];
  nova?: number | null;
  /** Open Food Facts ingredient analysis, e.g. en:non-vegan. */
  analysis?: string[];
}

const WARN_RATIO = 0.8;

const DIET_TERMS: Record<string, string[]> = {
  VEGAN: ["milk", "whey", "casein", "lactose", "butter", "cream", "cheese", "egg", "honey", "gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy", "e120", "carmine", "e441", "e542", "e904", "shellac"],
  VEGETARIAN: ["gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy", "e120", "carmine", "e441", "e542", "rennet"],
  GLUTEN_FREE: ["wheat", "barley", "rye", "spelt", "gluten", "malt", "semolina", "triticale"],
  LACTOSE_FREE: ["milk", "lactose", "whey", "cream", "butter", "cheese", "milk powder"],
};
const DIET_ALLERGENS: Record<string, string[]> = {
  VEGAN: ["milk", "eggs", "fish", "crustaceans", "molluscs"],
  VEGETARIAN: ["fish", "crustaceans", "molluscs"],
  GLUTEN_FREE: ["gluten"],
  LACTOSE_FREE: ["milk"],
};

/** Keyword fallback when a label has no structured allergen list (photo / manual). */
const ALLERGEN_TERMS: Record<string, string[]> = {
  gluten: ["wheat", "barley", "rye", "spelt", "gluten", "kamut", "semolina"],
  milk: ["milk", "lactose", "whey", "casein", "butter", "cream", "cheese", "yoghurt", "yogurt"],
  eggs: ["egg", "eggs", "albumin"],
  nuts: ["almond", "almonds", "hazelnut", "hazelnuts", "walnut", "walnuts", "cashew", "cashews", "pecan", "pistachio", "macadamia"],
  peanuts: ["peanut", "peanuts", "groundnut"],
  soybeans: ["soy", "soya", "soybean", "soybeans"],
  fish: ["fish", "anchovy", "tuna", "salmon", "cod"],
  crustaceans: ["shrimp", "prawn", "prawns", "crab", "lobster", "crustacean"],
  molluscs: ["mussel", "mussels", "oyster", "squid", "clam", "octopus", "mollusc"],
  "sesame-seeds": ["sesame"],
  celery: ["celery"],
  mustard: ["mustard"],
  lupin: ["lupin"],
  "sulphur-dioxide-and-sulphites": ["sulphite", "sulphites", "sulfite", "sulfites", "sulphur dioxide", "e220", "e221", "e222", "e223", "e224", "e226", "e227", "e228"],
};

const label = (id: string) => ALLERGENS.find((a) => a.id === id)?.label ?? id;
const fmt = (v: number) => v.toFixed(1);
const RANK: Record<Status, number> = { PASS: 0, WARN: 1, FAIL: 2 };
export const worst = (a: Status, b: Status): Status => (RANK[b] > RANK[a] ? b : a);

export function evaluate(rules: RuleProfile, input: EngineInput) {
  const fired: TriggeredRule[] = [];
  const n = input.nutrition;
  threshold(fired, "MAX_SUGAR", "Sugar", n.sugarG, rules.maxSugarPer100g);
  threshold(fired, "MAX_SALT", "Salt", n.saltG, rules.maxSaltPer100g);
  threshold(fired, "MAX_SAT_FAT", "Saturated fat", n.saturatedFatG, rules.maxSatFatPer100g);

  const hay = [...input.ingredients.map((i) => i.toLowerCase()), ...input.additiveCodes.map((c) => c.toLowerCase().replace(/\s/g, ""))];
  const declared = new Set(input.allergens ?? []);
  const traces = new Set(input.traces ?? []);
  // Structured allergen data wins; keywords only fill the gap for photo/manual labels.
  if (!input.allergens) for (const [id, terms] of Object.entries(ALLERGEN_TERMS)) if (terms.some((t) => hay.some((h) => containsWord(h, t)))) declared.add(id);

  for (const ex of rules.excludedIngredients) {
    const term = ex.trim().toLowerCase();
    if (term && hay.some((h) => containsWord(h, term))) fired.push({ ruleId: "EXCLUDED_INGREDIENT", severity: "FAIL", message: `Contains excluded ingredient: ${ex}`, actual: ex, threshold: "excluded" });
  }

  fired.push(...allergenRules(rules, declared, traces));

  const analysis = new Set(input.analysis ?? []);
  for (const tag of rules.dietaryTags) {
    const term = (DIET_TERMS[tag] ?? []).find((t) => hay.some((h) => containsWord(h, t)));
    const allergen = (DIET_ALLERGENS[tag] ?? []).find((a) => declared.has(a));
    const flagged = (tag === "VEGAN" && analysis.has("en:non-vegan")) || (tag === "VEGETARIAN" && analysis.has("en:non-vegetarian"));
    const why = term ?? (allergen ? label(allergen).toLowerCase() : flagged ? "animal-derived" : null);
    if (why) fired.push({ ruleId: `DIETARY_${tag}`, severity: "FAIL", message: `Not compatible with ${tag.replace("_", " ").toLowerCase()}: contains ${why}`, actual: why, threshold: tag });
  }

  if (rules.avoidUltraProcessed && input.nova === 4) {
    fired.push({ ruleId: "ULTRA_PROCESSED", severity: "WARN", message: "Ultra-processed food (NOVA 4)", actual: "NOVA 4", threshold: "avoid ultra-processed" });
  }

  const additives: AdditiveInfo[] = [];
  for (const code of new Set(input.additiveCodes.map((c) => c.toUpperCase().replace(/\s/g, "")))) {
    const a = ADDITIVES[code];
    if (!a) continue;
    additives.push(a);
    if (a.riskTier === "HIGH") fired.push({ ruleId: "HIGH_RISK_ADDITIVE", severity: "WARN", message: `${a.code} ${a.canonicalName} is a high-risk additive`, actual: a.code, threshold: "risk tier HIGH" });
    if (a.riskTier === "MODERATE") fired.push({ ruleId: "MODERATE_ADDITIVE", severity: "PASS", message: `${a.code} ${a.canonicalName} — moderate concern`, actual: a.code, threshold: "risk tier MODERATE" });
  }

  const status = fired.reduce<Status>((s, r) => worst(s, r.severity), "PASS");
  return { status, triggeredRules: fired, additives };
}

function allergenRules(rules: RuleProfile, declared: Set<string>, traces: Set<string>): TriggeredRule[] {
  const out: TriggeredRule[] = [];
  for (const id of rules.allergens ?? []) {
    if (declared.has(id)) out.push({ ruleId: "ALLERGEN", severity: "FAIL", message: `Contains ${label(id).toLowerCase()}, which is on your allergy list`, actual: id, threshold: "allergy" });
    else if (traces.has(id)) out.push({ ruleId: "ALLERGEN_TRACES", severity: "WARN", message: `May contain traces of ${label(id).toLowerCase()}`, actual: id, threshold: "allergy · traces" });
  }
  return out;
}

/** Allergen rules from an ingredient list alone (labels read by the AI path). */
export function allergenHits(rules: RuleProfile, ingredients: string[]): TriggeredRule[] {
  const hay = ingredients.map((i) => i.toLowerCase());
  const declared = new Set(Object.entries(ALLERGEN_TERMS).filter(([, t]) => t.some((x) => hay.some((h) => containsWord(h, x)))).map(([id]) => id));
  const traces = new Set<string>();
  for (const h of hay) if (/may contain|traces/.test(h)) for (const [id, t] of Object.entries(ALLERGEN_TERMS)) if (t.some((x) => containsWord(h, x))) { traces.add(id); declared.delete(id); }
  return allergenRules(rules, declared, traces);
}

function threshold(fired: TriggeredRule[], id: string, name: string, actual: number | null, max: number) {
  const limit = `${fmt(max)} g/100g`;
  if (actual == null) fired.push({ ruleId: id, severity: "WARN", message: `${name} not declared on label`, actual: "n/a", threshold: limit });
  else if (actual > max) fired.push({ ruleId: id, severity: "FAIL", message: `${name} exceeds your limit`, actual: `${fmt(actual)} g`, threshold: limit });
  else if (actual > max * WARN_RATIO) fired.push({ ruleId: id, severity: "WARN", message: `${name} is close to your limit`, actual: `${fmt(actual)} g`, threshold: limit });
}

/** Plain-language summary built only from the rules that fired — no model involved. */
export function ruleSummary(name: string, status: Status, rules: TriggeredRule[], extra: string[] = []) {
  const hits = rules.filter((r) => r.severity !== "PASS");
  const head =
    status === "PASS" ? `${name} fits every rule you set.` :
    status === "WARN" ? `${name} is within your rules, but close on ${hits.length === 1 ? "one point" : `${hits.length} points`}.` :
    `${name} breaks your rules.`;
  const body = hits.map((h) => (h.actual !== "n/a" && /g$/.test(h.actual) ? `${h.message} (${h.actual} vs ${h.threshold})` : h.message)).join(". ");
  return [head, body && body + ".", ...extra].filter(Boolean).join(" ");
}

/** Whole-word match, same semantics as the backend ("egg" ≠ "eggplant"). */
export function containsWord(haystack: string, term: string): boolean {
  const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (let from = 0; ; ) {
    const i = haystack.indexOf(term, from);
    if (i < 0) return false;
    if (!isWord(haystack[i - 1]) && !isWord(haystack[i + term.length])) return true;
    from = i + 1;
  }
}

/** Splits an ingredient list on top-level commas: "sugar, emulsifier (soy, sunflower)" → 2 items. */
export function splitIngredients(text: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of text.replace(/\s+/g, " ")) {
    if ("([".includes(ch)) depth++;
    if (")]".includes(ch)) depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim().replace(/\.$/, ""));
  return out.map((s) => s.replace(/_/g, "").toLowerCase());
}

/** E-numbers written inside an ingredient list ("colour (E150d)"). */
export function findECodes(text: string): string[] {
  return [...new Set([...text.matchAll(/\bE\s?(\d{3,4}[a-f]?)\b/gi)].map((m) => ("E" + m[1]).toUpperCase()))];
}
