import type { NutritionFacts } from "./types";

/**
 * Turns OCR text of a food label into structured values. Pure and deterministic.
 *
 * It reads the text as a stream, not line by line, because real labels come
 * as ruled tables, two values per line ("Masti 7,36 g – Zasićenje 1,87 g"),
 * multilingual rows whose value sits on the next line, and running sentences
 * ("energija 1188kJ/286kcal, masti 22,9g, …"). For every nutrient name it takes
 * the first amount that follows, before the next nutrient name. The first
 * column after a name is per 100 g on EU labels, so the first hit wins.
 *
 * Understands Serbian/Croatian/Bosnian and English names (with or without
 * diacritics, OCR often drops them), plus common CZ/RO/DE words on
 * multilingual packs.
 */
export interface ParsedLabel {
  nutrition: Partial<Record<keyof NutritionFacts, number>>;
  ingredients: string;
  found: number;
}

type Field = keyof NutritionFacts;

const NAMES: { field: Field; re: string }[] = [
  { field: "saturatedFatG", re: "zasicen\\w*|zasicenje|saturat\\w*|nasycen\\w*|gesattigt\\w*|of which saturates" },
  { field: "sugarG", re: "secer\\w*|sugars?|cukr\\w*|zahar\\w*|zucker" },
  { field: "carbohydrateG", re: "ugljen\\w* hidrat\\w*|ugljikohidrat\\w*|ugljeni|carbohydrat\\w*|sacharid\\w*|glucide|kohlenhydrat\\w*" },
  { field: "fiberG", re: "vlakn\\w*|fibre|fiber|vlaknin\\w*|ballaststoff\\w*|fibre alimentare" },
  { field: "proteinG", re: "protein\\w*|belancevin\\w*|bjelancevin\\w*|bilkovin\\w*|eiweiss" },
  { field: "saltG", re: "salt|so|sol|soli|sul|sare|salz" },
  { field: "fatG", re: "masti|mast|masnoc\\w*|fat|fats|tuky|grasimi|fett" },
];
const NAME_RE = new RegExp(`(?<![a-z])(${NAMES.map((n) => `(?<${n.field}>${n.re})`).join("|")})(?![a-z])`, "g");

/** Per-character normalisation that keeps string length, so indexes stay aligned. */
function normalise(raw: string): string {
  let out = "";
  for (const ch of raw.toLowerCase()) {
    const base = ch === "đ" ? "d" : ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += base.length === 1 ? base : base.length ? base[0] : " ";
  }
  return out
    // OCR digit repair (same length): O→0 and l/I/|→1 inside numbers, decimal comma → dot.
    .replace(/(?<=[\d<][.,]?)o(?=[\d.,\sgm%/]|$)/g, "0")
    .replace(/(?<=\d[.,]?)[li|](?=[\d.,\sgm%/]|$)/g, "1")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s/g, " ");
}

const AMOUNT = /(<\s*)?(\d{1,4}(?:\.\d{1,3})?)\s*(mg|µg|ug|g)?(?![\d.%])/;

function amountIn(window: string, field: Field): number | null {
  const m = window.match(AMOUNT);
  if (!m) return null;
  if (m[3] === "µg" || m[3] === "ug") return null; // vitamins/minerals, never a macro
  let token = m[2];
  // OCR reads the unit "g" as a trailing digit: "18,59" / "18,58" → 18.5 (salt legitimately has two decimals).
  if (!m[3] && (/^\d+\.\d9$/.test(token) || (field !== "saltG" && /^[1-9]\d*\.\d8$/.test(token)))) token = token.slice(0, -1);
  let v = parseFloat(token);
  if (m[3] === "mg") v /= 1000;
  // Per 100 g nothing exceeds 100 g: a lost decimal separator ("283" → 28.3).
  if (v > 100 && v / 10 <= 100) v = Math.round(v) / 10;
  return Number.isFinite(v) && v <= 100 ? v : null;
}

export function parseLabel(raw: string): ParsedLabel {
  const ingredients = findIngredients(raw);
  let s = normalise(raw);

  // The ingredient list mentions "šećer", "so"… with percentages: keep it out of the nutrient scan.
  const span = ingredientSpan(s);
  if (span) s = s.slice(0, span[0]) + " ".repeat(span[1] - span[0]) + s.slice(span[1]);

  const nutrition: ParsedLabel["nutrition"] = {};

  const kcal = s.match(/(\d{1,4}(?:\.\d{1,2})?)\s*kcal/);
  const kj = s.match(/(\d{2,5}(?:\.\d{1,2})?)\s*kj/);
  if (kcal) nutrition.energyKcal = parseFloat(kcal[1]);
  else if (kj) nutrition.energyKcal = Math.round(parseFloat(kj[1]) / 4.184);

  const hits = [...s.matchAll(NAME_RE)].map((m) => ({
    field: (Object.entries(m.groups ?? {}).find(([, v]) => v)?.[0] ?? "") as Field,
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));

  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (!h.field || nutrition[h.field] != null) continue;
    // "saturated fat" / "zasićene masti": the fat word belongs to the saturates row.
    if (h.field === "fatG" && /(saturat|zasic|nasycen)\w*\W{0,3}$/.test(s.slice(Math.max(0, h.start - 14), h.start))) continue;
    // "Salt equivalent" style words are fine; a lone "so"/"sol" deep inside prose is not a row name.
    const next = hits.slice(i + 1).find((x) => x.field && x.field !== h.field);
    const stop = Math.min(next ? next.start : s.length, h.end + 90);
    const v = amountIn(s.slice(h.end, stop).replace(/\d+(\.\d+)?\s*kj|\d+(\.\d+)?\s*kcal/g, " "), h.field);
    if (v != null) nutrition[h.field] = v;
  }

  sanitize(nutrition);
  return { nutrition, ingredients, found: Object.keys(nutrition).length };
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
 * clearly doesn't, try each macro at /10 (a lost decimal separator) and keep
 * the combination that best explains the declared kcal.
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

const INGREDIENTS_START = /(ingredients|sastojci|sastav|sestavine|zutaten|slozeni)\s*[:\-–]?\s*/i;
const INGREDIENTS_END = /\b(nutrition|hranljiv|hranjiv|nutritiv|prosecn|prosječn|prosečn|average|čuvati|cuvati|uslov|store|best before|najbolje|upotrebiti|rok|neto|net |proizvo|uvoznik|zemlja porekla|alergen|may contain|može sadržati|moze sadrzati|mogu[cć]e prisustvo)/i;

function ingredientSpan(s: string): [number, number] | null {
  const m = s.match(/(ingredients|sastojci|sastav|zutaten|slozeni)\s*[:\-–]/);
  if (!m || m.index == null) return null;
  const from = m.index;
  const rest = s.slice(from + m[0].length);
  const end = rest.search(/(nutrition|hranljiv|hranjiv|nutritiv|prosecn|average|cuvati|uslov|store|best before|najbolje|upotrebiti|alergen|energ)/);
  return [from, from + m[0].length + (end > 0 ? end : Math.min(rest.length, 500))];
}

function findIngredients(raw: string): string {
  const flat = raw.replace(/\s*\n\s*/g, " ");
  const start = flat.search(INGREDIENTS_START);
  if (start < 0) return "";
  const rest = flat.slice(start).replace(INGREDIENTS_START, "");
  const end = rest.search(INGREDIENTS_END);
  const body = (end > 0 ? rest.slice(0, end) : rest.slice(0, 600)).trim();
  return body.replace(/[.;]\s*$/, "").slice(0, 1200);
}
