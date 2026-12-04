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
  nutriscore?: string | null;
  /** Open Food Facts ingredient analysis, e.g. en:non-vegan. */
  analysis?: string[];
}

const WARN_RATIO = 0.8;

const DIET_TERMS: Record<string, string[]> = {
  VEGAN: ["milk", "whey", "casein", "lactose", "butter", "cream", "cheese", "egg", "honey", "gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy", "e120", "carmine", "e441", "e542", "e904", "shellac", "mleko", "mleka", "surutka", "kazein", "laktoza", "maslac", "pavlaka", "sir", "jaja", "jaje", "med", "želatin", "zelatin", "meso", "svinjetina", "govedina", "piletina", "riba", "tuna", "milch", "käse", "ei", "eier", "honig", "fleisch", "melk", "kaas", "honing", "vlees", "lait", "fromage", "miel", "viande", "latte", "formaggio", "miele", "carne", "leche", "queso", "huevo"],
  VEGETARIAN: ["gelatin", "gelatine", "beef", "pork", "chicken", "fish", "anchovy", "e120", "carmine", "e441", "e542", "rennet", "želatin", "zelatin", "meso", "svinjetina", "govedina", "piletina", "riba", "tuna", "sirište", "siriste", "fleisch", "vlees", "viande", "gélatine", "carne", "gelatina"],
  GLUTEN_FREE: ["wheat", "barley", "rye", "spelt", "gluten", "malt", "semolina", "triticale", "pšenica", "psenica", "pšenično", "psenicno", "raž", "ječam", "jecam", "spelta", "griz", "slad", "weizen", "dinkel", "roggen", "gerste", "tarwe", "rogge", "gerst", "blé", "seigle", "orge", "frumento", "segale", "orzo", "trigo", "centeno", "cebada"],
  LACTOSE_FREE: ["milk", "lactose", "whey", "cream", "butter", "cheese", "milk powder", "mleko", "mleka", "laktoza", "surutka", "pavlaka", "maslac", "sir", "mleko u prahu", "milch", "laktose", "molke", "sahne", "melk", "lait", "lactosérum", "latte", "leche", "lactosa"],
};
const DIET_ALLERGENS: Record<string, string[]> = {
  VEGAN: ["milk", "eggs", "fish", "crustaceans", "molluscs"],
  VEGETARIAN: ["fish", "crustaceans", "molluscs"],
  GLUTEN_FREE: ["gluten"],
  LACTOSE_FREE: ["milk"],
};

/**
 * Ingredient groups (rules.avoid). Serbian/Croatian and English, with and
 * without diacritics, because labels are read by OCR. Whole-word matches.
 */
const AVOID_TERMS: Record<string, string[]> = {
  spicy: ["chili", "chilli", "čili", "cili", "ljuta paprika", "ljute paprike", "ljuta", "ljuti", "ljuto", "ljute papričice", "papričica", "papricica", "feferon", "feferoni", "kajenski biber", "kajenska paprika", "cayenne", "jalapeño", "jalapeno", "habanero", "kapsaicin", "capsaicin", "tabasco", "sriracha", "harissa", "wasabi", "hot pepper", "hot sauce", "ljuti sos", "aleva paprika ljuta", "peperoncino", "scharf", "chilischoten", "peperoni", "pikant", "cayennepfeffer", "sambal", "piment", "piment fort", "piccante", "peperoncini", "picante", "guindilla", "chipotle"],
  pork: ["pork", "svinjetina", "svinjsko", "svinjska", "svinjski", "svinjske", "svinjsko meso", "svinjska mast", "mast svinjska", "slanina", "bacon", "ham", "šunka", "sunka", "lard", "gelatin", "gelatine", "želatin", "zelatin", "želatina", "zelatina", "e441", "prosciutto", "pršut", "prsut", "čvarci", "cvarci", "schwein", "schweinefleisch", "schweinespeck", "speck", "schinken", "schmalz", "varken", "varkensvlees", "spek", "reuzel", "porc", "jambon", "saindoux", "maiale", "suino", "pancetta", "strutto", "cerdo", "jamón", "manteca de cerdo", "tocino", "gélatine", "gelatina"],
  alcohol: ["alcohol", "alkohol", "etanol", "ethanol", "rum", "vino", "wine", "pivo", "beer", "liker", "liqueur", "rakija", "brandy", "konjak", "cognac", "whisky", "viski", "vodka", "votka", "e1510", "wein", "bier", "likör", "alcool", "vin", "bière", "birra", "liquore", "cerveza", "licor", "ron"],
  caffeine: ["caffeine", "kofein", "coffee", "kafa", "kava", "guarana", "mate", "taurin", "taurine", "energy drink", "zeleni čaj", "green tea", "kola orah", "cola nut", "koffein", "kaffee", "cafeïne", "koffie", "caféine", "café", "caffeina", "caffè", "cafeína"],
  sweeteners: ["aspartam", "aspartame", "acesulfam", "acesulfame", "acesulfam k", "saharin", "saccharin", "sukraloza", "sucralose", "ciklamat", "cyclamate", "steviol", "stevia", "stevija", "sorbitol", "maltitol", "ksilitol", "xylitol", "eritritol", "erythritol", "zaslađivač", "zasladjivac", "zaslađivači", "sweetener", "sweeteners", "e420", "e421", "e950", "e951", "e952", "e953", "e954", "e955", "e960", "e961", "e962", "e965", "e966", "e967", "e968", "süßstoff", "süßstoffe", "zoetstof", "zoetstoffen", "édulcorant", "édulcorants", "dolcificante", "dolcificanti", "edulcorante", "edulcorantes", "sucralosa", "aspartamo"],
  "palm-oil": ["palm oil", "palmino ulje", "palmina mast", "palmina masnoća", "palm fat", "palmino", "palmina", "palm kernel", "palmitinsko", "biljna mast (palma)", "palma", "palmöl", "palmfett", "palmkernöl", "palmolie", "palmvet", "huile de palme", "graisse de palme", "olio di palma", "grasso di palma", "aceite de palma", "grasa de palma"],
  msg: ["mononatrijum glutamat", "mononatrijum-glutamat", "natrijum glutamat", "monosodium glutamate", "msg", "glutamat", "glutamate", "e621", "e620", "e622", "e623", "e624", "e625", "pojačivač ukusa", "pojacivac ukusa", "flavour enhancer", "flavor enhancer", "mononatriumglutamat", "geschmacksverstärker", "smaakversterker", "glutamate monosodique", "exhausteur de goût", "glutammato monosodico", "esaltatore di sapidità", "glutamato monosódico", "potenciador del sabor"],
};

/** Keyword fallback when a label has no structured allergen list (photo / manual). */
const ALLERGEN_TERMS: Record<string, string[]> = {
  gluten: ["wheat", "barley", "rye", "spelt", "gluten", "kamut", "semolina", "pšenica", "psenica", "pšenično", "psenicno", "pšenični", "raž", "raz", "ražano", "ječam", "jecam", "ječmeni", "spelta", "pir", "ovas", "zob", "griz", "durum", "weizen", "weizenmehl", "dinkel", "roggen", "gerste", "hafer", "tarwe", "tarwebloem", "rogge", "gerst", "haver", "blé", "farine de blé", "seigle", "orge", "avoine", "épeautre", "frumento", "farina di frumento", "grano", "segale", "orzo", "avena", "farro", "trigo", "harina de trigo", "centeno", "cebada", "avena"],
  milk: ["milk", "lactose", "whey", "casein", "butter", "cream", "cheese", "yoghurt", "yogurt", "mleko", "mlijeko", "mlečni", "mlecni", "mleka", "laktoza", "surutka", "kazein", "maslac", "pavlaka", "vrhnje", "sir", "jogurt", "mileram", "mlečna mast", "milch", "milchpulver", "magermilch", "sahne", "käse", "molke", "joghurt", "melk", "melkpoeder", "room", "boter", "kaas", "wei", "lait", "crème", "beurre", "fromage", "lactosérum", "latte", "panna", "burro", "formaggio", "siero di latte", "leche", "nata", "mantequilla", "queso", "suero de leche", "lactosa", "laktose"],
  eggs: ["egg", "eggs", "albumin", "jaja", "jaje", "jaja u prahu", "jajni", "belance", "žumance", "zumance", "ei", "eier", "eigelb", "vollei", "eieren", "œuf", "oeuf", "œufs", "oeufs", "uovo", "uova", "huevo", "huevos"],
  nuts: ["almond", "almonds", "hazelnut", "hazelnuts", "walnut", "walnuts", "cashew", "cashews", "pecan", "pistachio", "macadamia", "lešnik", "lesnik", "lešnici", "lesnici", "badem", "bademi", "orah", "orasi", "indijski orah", "pistać", "pistac", "makadamija", "haselnüsse", "haselnuss", "mandeln", "mandel", "walnüsse", "cashewkerne", "hazelnoten", "hazelnoot", "amandelen", "walnoten", "noisettes", "noisette", "amandes", "noix", "nocciole", "mandorle", "noci", "avellanas", "almendras", "nueces"],
  peanuts: ["peanut", "peanuts", "groundnut", "kikiriki", "erdnüsse", "erdnuss", "pinda", "pinda's", "pindas", "arachides", "arachide", "cacahuètes", "arachidi", "cacahuetes", "cacahuete"],
  soybeans: ["soy", "soya", "soybean", "soybeans", "soja", "soje", "sojin", "sojino", "sojina", "sojinog", "sojalecithin", "sojalecithine", "soia", "lecitina di soia", "lecitina de soja", "lécithine de soja"],
  fish: ["fish", "anchovy", "tuna", "salmon", "cod", "riba", "ribe", "ribu", "riblje", "riblji", "tuna", "tune", "tunjevina", "losos", "sardina", "sardine", "bakalar", "inćun", "incun", "fisch", "thunfisch", "lachs", "vis", "tonijn", "zalm", "poisson", "thon", "saumon", "pesce", "tonno", "salmone", "pescado", "atún", "salmón"],
  crustaceans: ["shrimp", "prawn", "prawns", "crab", "lobster", "crustacean", "rakovi", "rak", "škampi", "skampi", "kozice", "jastog", "krebstiere", "garnelen", "schaaldieren", "garnalen", "crustacés", "crevettes", "crostacei", "gamberi", "crustáceos", "gambas"],
  molluscs: ["mussel", "mussels", "oyster", "squid", "clam", "octopus", "mollusc", "školjke", "skoljke", "dagnje", "lignje", "hobotnica", "mekušci", "mekusci", "weichtiere", "weekdieren", "mollusques", "molluschi", "moluscos"],
  "sesame-seeds": ["sesame", "susam", "susama", "tahini", "sesam", "sésame", "sesamo", "sésamo"],
  celery: ["celery", "celer", "celera", "sellerie", "selderij", "céleri", "sedano", "apio"],
  mustard: ["mustard", "slačica", "slacica", "senf", "gorušica", "gorusica", "mosterd", "moutarde", "senape", "mostaza"],
  lupin: ["lupin", "lupina", "vučji bob", "vucji bob", "lupine", "lupinen", "lupino", "altramuz"],
  "sulphur-dioxide-and-sulphites": ["sulphite", "sulphites", "sulfite", "sulfites", "sulphur dioxide", "e220", "e221", "e222", "e223", "e224", "e226", "e227", "e228", "sulfit", "sulfiti", "sumpor dioksid", "sumpor-dioksid", "schwefeldioxid", "sulfiet", "sulfieten", "anhydride sulfureux", "solfiti", "anidride solforosa", "sulfitos"],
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
  if (rules.maxFatPer100g != null) threshold(fired, "MAX_FAT", "Fat", n.fatG, rules.maxFatPer100g);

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
  fired.push(...avoidRules(rules, hay));

  const analysis = new Set(input.analysis ?? []);
  for (const tag of rules.dietaryTags) {
    const term = (DIET_TERMS[tag] ?? []).find((t) => hay.some((h) => containsWord(h, t)));
    const allergen = (DIET_ALLERGENS[tag] ?? []).find((a) => declared.has(a));
    const flagged = (tag === "VEGAN" && analysis.has("en:non-vegan")) || (tag === "VEGETARIAN" && analysis.has("en:non-vegetarian"));
    const why = term ?? (allergen ? label(allergen).toLowerCase() : flagged ? "animal-derived" : null);
    if (why) fired.push({ ruleId: `DIETARY_${tag}`, severity: "FAIL", message: `Not compatible with ${tag.replace("_", " ").toLowerCase()}: contains ${why}`, actual: why, threshold: tag });
  }

  if (rules.maxNutriScore && input.nutriscore && /^[a-e]$/.test(input.nutriscore)) {
    const over = input.nutriscore.charCodeAt(0) - rules.maxNutriScore.charCodeAt(0);
    if (over > 0) fired.push({ ruleId: "NUTRI_SCORE", severity: over === 1 ? "WARN" : "FAIL", message: `Nutri-Score ${input.nutriscore.toUpperCase()} is below your minimum ${rules.maxNutriScore.toUpperCase()}`, actual: input.nutriscore.toUpperCase(), threshold: rules.maxNutriScore.toUpperCase() });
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

function avoidRules(rules: RuleProfile, hay: string[]): TriggeredRule[] {
  const out: TriggeredRule[] = [];
  for (const id of rules.avoid ?? []) {
    const hit = (AVOID_TERMS[id] ?? []).find((t) => hay.some((h) => containsWord(h, t)));
    if (hit) out.push({ ruleId: `AVOID_${id}`, severity: "FAIL", message: `Contains ${hit} (${id})`, actual: hit, threshold: id });
  }
  return out;
}

/**
 * Rules the backend doesn't know (allergens, avoid groups, total fat), applied
 * to a scan that came back from the AI path.
 */
export function clientOnlyHits(rules: RuleProfile, ingredients: string[], fatG: number | null | undefined): TriggeredRule[] {
  const out = allergenHits(rules, ingredients);
  out.push(...avoidRules(rules, [...ingredients.map((i) => i.toLowerCase()), ...findECodes(ingredients.join(", ")).map((c) => c.toLowerCase())]));
  if (rules.maxFatPer100g != null) threshold(out, "MAX_FAT", "Fat", fatG ?? null, rules.maxFatPer100g);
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
