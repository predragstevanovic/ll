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
 * Understands the EU nutrition table in Serbian/Croatian/Bosnian, English,
 * German, Dutch, French, Italian, Spanish, Portuguese, Polish, Czech,
 * Hungarian, Romanian and Slovenian (with or without diacritics, OCR often
 * drops them), and the US/Canada "Nutrition Facts" panel: values per serving
 * are converted to per 100 g using the serving size, sodium becomes salt.
 */
export interface ParsedLabel {
  nutrition: Partial<Record<keyof NutritionFacts, number>>;
  ingredients: string;
  found: number;
  /** "serving" when a US-style panel had no gram serving size to convert from. */
  basis: "100g" | "serving";
  /** US panel detected (values were per serving). */
  usPanel: boolean;
}

type Field = keyof NutritionFacts;

const NAMES: { field: Field | "sodium"; re: string }[] = [
  { field: "saturatedFatG", re: "zasicen\\w*|zasicenje|saturat\\w*|satures|saturi|saturadas|saturados|nasycen\\w*|nasycone|gesattigte\\w*|verzadigd\\w*|telitett\\w*|nasicene|saturate|of which saturates" },
  { field: "sugarG", re: "secer\\w*|sugars?|cukr\\w*|zahar\\w*|zucker|suikers?|sucres?|zuccheri|azucares|acucares|cukrok|sladkorji" },
  { field: "carbohydrateG", re: "ugljen\\w* ?h[il1]drat\\w*|ugljikohidrat\\w*|ugljen\\w*|carbohydrat\\w*|sacharid\\w*|glucides?|kohlenhydrat\\w*|koolhydrat\\w*|carboidrati|hidratos de carbono|weglowodany|szenhidrat\\w*|ogljikovi hidrati|hidrati" },
  { field: "fiberG", re: "vlakn\\w*|fibre|fiber|vlaknin\\w*|ballaststoff\\w*|voedingsvezel\\w*|vezels?|fibres alimentaires|fibra|fibras|blonnik|rost|fibre alimentare|dietary fiber" },
  { field: "proteinG", re: "protein\\w*|belancevin\\w*|bjelancevin\\w*|beljakovine|bilkovin\\w*|eiwei\\w*|eiwit\\w*|bialko|feherje|proteines" },
  { field: "saltG", re: "salt|so|sol|soli|sul|sare|salz|zout|sel|sale|sal|so\\b" },
  { field: "sodium", re: "sodium|natrium|sodio" },
  { field: "fatG", re: "mast[il1|]|masti|mast|masnoc\\w*|fat|fats|total fat|tuky|grasimi|fett|vet|vetten|matieres grasses|grassi|grasas|lipidos|gorduras|tluszcz|zsir|mascobe|mascoba" },
];
const NAME_RE = new RegExp(`(?<![a-z])(${NAMES.map((n) => `(?<${n.field}>${n.re})`).join("|")})(?![a-z])`, "g");

/** Per-character normalisation that keeps string length, so indexes stay aligned. */
/** Letters that NFD doesn't decompose, mapped to one ASCII letter (length kept). */
const SPECIAL: Record<string, string> = { "đ": "d", "ł": "l", "ß": "s", "ø": "o", "æ": "a", "œ": "o", "ı": "i" };

function normalise(raw: string): string {
  let out = "";
  for (const ch of raw.toLowerCase()) {
    const base = SPECIAL[ch] ?? ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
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

function amountIn(window: string, field: Field | "sodium"): number | null {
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
  let sodium: number | null = null;
  const usPanel = /nutrition facts|serving size|daily value|valeur quotidienne/.test(s);

  const kcal = s.match(/(\d{1,4}(?:\.\d{1,2})?)\s*kcal/) ?? (usPanel ? s.match(/calories\D{0,12}?(\d{1,4})(?![\d.%])/) : null);
  const kj = s.match(/(\d{2,5}(?:\.\d{1,2})?)\s*kj/);
  if (kcal) nutrition.energyKcal = parseFloat(kcal[1]);
  else if (kj) nutrition.energyKcal = Math.round(parseFloat(kj[1]) / 4.184);

  const all = [...s.matchAll(NAME_RE)].map((m) => ({
    field: (Object.entries(m.groups ?? {}).find(([, v]) => v)?.[0] ?? "") as Field | "sodium",
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));

  // "Saturated Fat" / "zasićene masti": that fat word is part of the saturates row name, not a row.
  const hits = all.filter((h) => !(h.field === "fatG" && /(saturat|zasic|nasycen|satur)\w*\W{0,3}$/.test(s.slice(Math.max(0, h.start - 14), h.start))));

  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    if (!h.field || (h.field === "sodium" ? sodium != null : nutrition[h.field] != null)) continue;
    const next = hits.slice(i + 1).find((x) => x.field && x.field !== h.field);
    const stop = Math.min(next ? next.start : s.length, h.end + 90);
    const v = amountIn(s.slice(h.end, stop).replace(/\d+(\.\d+)?\s*kj|\d+(\.\d+)?\s*kcal/g, " "), h.field as Field | "sodium");
    if (v == null) continue;
    if (h.field === "sodium") sodium = v;
    else nutrition[h.field] = v;
  }

  columnLayout(s, hits, nutrition);

  // Salt = sodium × 2.5 (EU Regulation 1169/2011, Annex I); US panels list only sodium.
  if (nutrition.saltG == null && sodium != null) nutrition.saltG = Math.round(sodium * 2.5 * 100) / 100;

  let basis: ParsedLabel["basis"] = "100g";
  if (usPanel) {
    const serving = s.match(/serving size[^(\n]{0,40}\((\d{1,4}(?:\.\d)?)\s*(g|ml)\)/) ?? s.match(/serving size\D{0,20}?(\d{1,4}(?:\.\d)?)\s*(g|ml)\b/);
    const grams = serving ? parseFloat(serving[1]) : NaN;
    if (grams > 0) {
      const f = 100 / grams;
      for (const k of Object.keys(nutrition) as Field[]) nutrition[k] = Math.round(nutrition[k]! * f * 10) / 10;
    } else basis = "serving";
  }

  sanitize(nutrition);
  return { nutrition, ingredients, found: Object.keys(nutrition).length, basis, usPanel };
}

/**
 * Two-column tables often come out of OCR as all the names first, then all
 * the values ("Masti / Ugljeni hidrati / So … 30 g / 5,1 g / 1,3 g"). When a
 * run of at least three names has no number between them, the amounts after
 * the run are given to the names in the same order. Fills only what the
 * stream reading above left empty, or what it took from that value column.
 */
function columnLayout(s: string, hits: { field: Field | "sodium"; start: number; end: number }[], nutrition: ParsedLabel["nutrition"]) {
  const strip = (t: string) => t.replace(/\d+(\.\d+)?\s*kj|\d+(\.\d+)?\s*kcal/g, " ");
  let i = 0;
  while (i < hits.length) {
    let j = i;
    while (j + 1 < hits.length && !/\d/.test(strip(s.slice(hits[j].end, hits[j + 1].start)))) j++;
    const run = hits.slice(i, j + 1).filter((h, k, a) => h.field && a.findIndex((x) => x.field === h.field) === k);
    if (run.length >= 3) {
      const tail = strip(s.slice(hits[j].end, hits[j].end + 400));
      const amounts = [...tail.matchAll(/(<\s*)?(\d{1,4}(?:\.\d{1,3})?)\s*(mg|g)?(?![\d.%])/g)].slice(0, run.length);
      if (amounts.length === run.length) {
        run.forEach((h, k) => {
          if (h.field === "sodium") return;
          const v = amountIn(amounts[k][0], h.field);
          if (v != null) nutrition[h.field] = v;
        });
      }
    }
    i = j + 1;
  }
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

const INGREDIENTS_START = /(ingredients|sastojci|sastav|sestavine|zutaten|ingredi[eë]nten|ingr[ée]dients|ingredienti|ingredientes|sk[łl]adniki|slo[zž]en[ií]|[öo]sszetev[őo]k|ingrediente|i[çc]indekiler)\s*[:\-–]?\s*/i;
const INGREDIENTS_END = /\b(n[äa]hrwert|voedingswaarde|valeurs? nutritionnelles?|valori nutrizionali|informaci[oó]n nutricional|warto[śs][ćc] od[żz]ywcza|kann spuren|kan sporen|peut contenir|pu[òo] contenere|puede contener|mindestens haltbar|ten minste houdbaar|[àa] consommer|da consumarsi|consumir preferentemente|nutrition|hranljiv|hranjiv|nutritiv|prosecn|prosječn|prosečn|average|čuvati|cuvati|uslov|store|best before|najbolje|upotrebiti|rok|neto|net |proizvo|uvoznik|zemlja porekla|alergen|may contain|može sadržati|moze sadrzati|mogu[cć]e prisustvo)/i;

function ingredientSpan(s: string): [number, number] | null {
  const m = s.match(/(ingredients|sastojci|sastav|zutaten|ingredienten|ingredienti|ingredientes|skladniki|slozeni|osszetevok|ingrediente|icindekiler)\s*[:\-–]/);
  if (!m || m.index == null) return null;
  const from = m.index;
  const rest = s.slice(from + m[0].length);
  const end = rest.search(/(nutrition|hranljiv|hranjiv|nutritiv|prosecn|average|cuvati|uslov|store|best before|najbolje|upotrebiti|alergen|energ|nahrwert|voedingswaarde|valeur|valori|informacion nutricional|wartosc|brennwert|kann spuren|kan sporen|peut contenir|calories|serving size)/);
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
