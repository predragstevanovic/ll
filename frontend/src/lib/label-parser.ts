import type { NutritionFacts } from "./types";

/**
 * Turns OCR text of a nutrition table + ingredient list into structured values.
 * Pure and deterministic. Understands English and Serbian/Croatian/Bosnian
 * labels, with or without diacritics (OCR often drops them).
 */
export interface ParsedLabel {
  nutrition: Partial<Record<keyof NutritionFacts, number>>;
  ingredients: string;
  found: number;
}

type Field = keyof NutritionFacts;

// Order matters: more specific rows first, so "saturates" is not read as "fat".
const ROWS: { field: Field; match: RegExp; skip?: RegExp }[] = [
  { field: "saturatedFatG", match: /(saturat|zasicen|zasicene|zasic)/ },
  { field: "sugarG", match: /(sugar|secer|seceri|šećer)/, skip: /(alkohol|polyol|poliol)/ },
  { field: "carbohydrateG", match: /(carbohydrat|ugljen|ugljik|ugljeni|hidrat)/, skip: /(secer|sugar)/ },
  { field: "fiberG", match: /(fibre|fiber|vlakn)/ },
  { field: "proteinG", match: /(protein|belancevin|bjelancevin)/ },
  { field: "saltG", match: /(^|[^a-z])(salt|so|sol|soli)([^a-z]|$)/, skip: /(sodium|natrij)/ },
  { field: "fatG", match: /(^|[^a-z])(fat|fats|masti|mast|masnoc|masnoce|ukupne masti)([^a-z]|$)/, skip: /(saturat|zasic|kiselin|acid)/ },
];

const strip = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

/** OCR confuses O/0, l/1 and uses decimal commas. Only applied inside number-ish tokens. */
const fixDigits = (s: string) =>
  s
    .replace(/(?<=[\d<][.,]?)[oO](?=[\d.,\sgm%]|$)/g, "0")
    .replace(/(?<=\d[.,]?)[lI|](?=[\d.,\sgm%]|$)/g, "1")
    .replace(/(\d),(\d)/g, "$1.$2");

function firstAmount(text: string, field?: Field): number | null {
  // A table value, not a percentage from the ingredient list ("cocoa 8%").
  const m = fixDigits(text).match(/<?\s*(\d{1,4}(?:\.\d{1,3})?)\s*(mg|g)?(?![\d.%])/);
  if (!m) return null;
  let token = m[1];
  // OCR often reads the unit "g" as a trailing 9: "18,59" next to nothing → 18.5
  // Same for "g" read as 8 ("18,58"); salt legitimately has two decimals ("0,45"), so not for salt.
  if (!m[2] && (/^\d+\.\d9$/.test(token) || (field !== "saltG" && /^[1-9]\d*\.\d8$/.test(token)))) token = token.slice(0, -1);
  let v = parseFloat(token);
  if (m[2] === "mg") v /= 1000;
  return Number.isFinite(v) ? v : null;
}

export function parseLabel(raw: string): ParsedLabel {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nutrition: ParsedLabel["nutrition"] = {};

  for (const line of lines) {
    const s = strip(line);
    // Ingredient lists are long comma-separated sentences; nutrient rows are not.
    if (INGREDIENTS_START.test(line) || (line.match(/,\s/g)?.length ?? 0) >= 3) continue;

    // Energy: prefer kcal ("1676 kJ / 400 kcal" → 400).
    if (nutrition.energyKcal == null && /(energ|kcal|kalorij)/.test(s)) {
      const kcal = fixDigits(s).match(/(\d{1,4}(?:\.\d)?)\s*kcal/);
      const kj = fixDigits(s).match(/(\d{2,5}(?:\.\d)?)\s*kj/);
      if (kcal) nutrition.energyKcal = parseFloat(kcal[1]);
      else if (kj) nutrition.energyKcal = Math.round(parseFloat(kj[1]) / 4.184);
    }

    for (const row of ROWS) {
      if (nutrition[row.field] != null) continue;
      const m = s.match(row.match);
      if (!m || row.skip?.test(s)) continue;
      // The value is the first amount after the row name (the per-100 g column comes first).
      const after = line.slice(Math.min(line.length, (m.index ?? 0) + m[0].length));
      let v = firstAmount(after, row.field);
      // Per 100 g nothing exceeds 100 g: a lost decimal separator ("283" → 28.3).
      if (v != null && v > 100 && v / 10 <= 100) v = Math.round(v) / 10;
      if (v != null && v <= 100) nutrition[row.field] = v;
      break; // one field per line
    }
  }

  sanitize(nutrition);

  return { nutrition, ingredients: findIngredients(raw), found: Object.keys(nutrition).length };
}

/** Physical consistency checks that repair typical OCR slips. Mutates and returns `n`. */
export function sanitize(n: ParsedLabel["nutrition"]) {
  // A part can't exceed its whole (lost decimal: 91 → 9.1).
  const fix = (part: Field, whole: Field) => {
    const p = n[part], w = n[whole];
    if (p != null && w != null && p > w && p / 10 <= w) n[part] = p / 10;
  };
  fix("saturatedFatG", "fatG");
  fix("sugarG", "carbohydrateG");
  energyCheck(n);
  return n;
}

/**
 * Energy must roughly equal 9·fat + 4·carbs + 4·protein + 2·fibre. When it
 * doesn't, try each macro at /10 (a lost decimal separator) and keep the
 * combination that best explains the declared kcal.
 */
function energyCheck(n: ParsedLabel["nutrition"]) {
  const kcal = n.energyKcal;
  const macros = (["fatG", "carbohydrateG", "proteinG", "fiberG"] as const).filter((k) => n[k] != null);
  if (kcal == null || kcal < 20 || macros.length < 2) return;
  const factor = { fatG: 9, carbohydrateG: 4, proteinG: 4, fiberG: 2 } as const;
  const energy = (vals: Record<string, number>) => macros.reduce((e, k) => e + factor[k] * vals[k], 0);
  const base = Object.fromEntries(macros.map((k) => [k, n[k]!])) as Record<string, number>;
  let best = base, bestErr = Math.abs(energy(base) - kcal);
  if (bestErr / kcal < 0.15) return; // labels round; only repair a clear mismatch
  for (let mask = 1; mask < 1 << macros.length; mask++) {
    const trial = { ...base };
    macros.forEach((k, i) => { if (mask & (1 << i)) trial[k] = base[k] / 10; });
    const err = Math.abs(energy(trial) - kcal);
    if (err < bestErr * 0.5) { best = trial; bestErr = err; }
  }
  if (best !== base && bestErr / kcal < 0.15) for (const k of macros) n[k] = Math.round(best[k] * 100) / 100;
}

const INGREDIENTS_START = /(ingredients|sastojci|sastav|sestavine|zutaten)\s*[:\-–]?\s*/i;
const INGREDIENTS_END = /\b(nutrition|hranljiv|hranjiv|nutritiv|prosecn|prosječn|average|čuvati|cuvati|store|best before|najbolje|upotrebiti|rok|neto|net |proizvo|uvoznik|zemlja porekla|may contain|može sadržati|moze sadrzati)/i;

function findIngredients(raw: string): string {
  const flat = raw.replace(/\s*\n\s*/g, " ");
  const start = flat.search(INGREDIENTS_START);
  if (start < 0) return "";
  const rest = flat.slice(start).replace(INGREDIENTS_START, "");
  const end = rest.search(INGREDIENTS_END);
  const body = (end > 0 ? rest.slice(0, end) : rest.slice(0, 600)).trim();
  // Keep "may contain" lines out of the main list; they are traces, not ingredients.
  return body.replace(/[.;]\s*$/, "").slice(0, 1200);
}
