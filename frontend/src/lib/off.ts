import { catalogProduct } from "./catalog";
import { evaluate, findECodes, ruleSummary, splitIngredients } from "./engine";
import { supabase, supabaseConfigured } from "./supabase";
import type { NutritionFacts, ProductMeta, RuleProfile, ScanResponse, Status } from "./types";

/**
 * Open Food Facts: free, open database (ODbL) of ~4M products. The browser
 * calls it directly (CORS is open), so the barcode path needs no backend and
 * no AI. The verdict still comes from the deterministic engine.
 */
const BASE = "https://world.openfoodfacts.org";
const FIELDS = [
  "code", "product_name", "product_name_en", "brands", "image_front_small_url", "image_front_url", "nutriments",
  "ingredients_text_en", "ingredients_text", "allergens_tags", "traces_tags", "additives_tags", "nutriscore_grade",
  "nova_group", "categories_tags", "compared_to_category", "serving_size", "serving_quantity", "ingredients_analysis_tags",
].join(",");

export interface OffProduct {
  code: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  image_front_small_url?: string;
  image_front_url?: string;
  nutriments?: Record<string, number | string | undefined>;
  ingredients_text_en?: string;
  ingredients_text?: string;
  allergens_tags?: string[];
  traces_tags?: string[];
  additives_tags?: string[];
  nutriscore_grade?: string;
  nova_group?: number;
  categories_tags?: string[];
  compared_to_category?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  ingredients_analysis_tags?: string[];
  /** Where the data came from when it wasn't Open Food Facts live: LabelLens community base, or our copy of OFF. */
  ll_source?: "community" | "cache" | "offline";
}

export class ProductNotFound extends Error {}

/** EAN-8 / EAN-13 / UPC-A check digit. */
export function validBarcode(raw: string): boolean {
  const code = raw.replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(code.length)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Product by barcode. The LabelLens product base is asked in parallel with
 * Open Food Facts: a community-verified label (typed or photographed by users,
 * confirmed by a second user or an analyst) wins; when Open Food Facts is down
 * or doesn't know the product, our own copy answers instead.
 */
export async function fetchProduct(code: string, signal?: AbortSignal): Promise<OffProduct> {
  // Offline catalog first: instant, and the only source without signal.
  const local = await catalogProduct(code);
  if (local) {
    if (typeof navigator !== "undefined" && !navigator.onLine) return local;
    // A community-verified label still wins, if the base answers quickly.
    const own = await Promise.race([ownProduct(code).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 350))]);
    return own?.ll_source === "community" ? own : local;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Offline: this product is not in the offline catalog");
  const own = ownProduct(code).catch(() => null);
  const off = fetchOff(code, signal);
  // The own base usually answers first; give it a moment, OFF keeps loading meanwhile.
  const mine = await Promise.race([own, new Promise<undefined>((r) => setTimeout(r, 900))]);
  if (mine?.ll_source === "community") { off.catch(() => {}); return mine; }
  try {
    return await off;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    const fallback = (await own) ?? null;
    if (fallback) return fallback;
    throw e;
  }
}

async function fetchOff(code: string, signal?: AbortSignal): Promise<OffProduct> {
  const res = await fetch(`${BASE}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`, { signal });
  if (res.status === 404) throw new ProductNotFound(code);
  if (!res.ok) throw new Error(`Open Food Facts is unavailable (${res.status})`);
  const body = await res.json();
  if (body.status !== 1 || !body.product) throw new ProductNotFound(code);
  return { ...body.product, code };
}

interface ProductRow {
  barcode: string; name: string; brand: string | null; nutrition: Record<string, number | null>; nutriscore: string | null;
  nova: number | null; ingredients: string | null; allergens: string[]; additives: string[]; image_url: string | null;
  categories_tags: string[]; off_category: string | null; source: string;
}

const NUT: Record<string, string> = {
  energyKcal: "energy-kcal_100g", fatG: "fat_100g", saturatedFatG: "saturated-fat_100g", carbohydrateG: "carbohydrates_100g",
  sugarG: "sugars_100g", fiberG: "fiber_100g", proteinG: "proteins_100g", saltG: "salt_100g",
};

/** A row of public.products in Open Food Facts shape, so the rule engine treats both alike. */
export function rowToProduct(r: ProductRow): OffProduct {
  const nutriments: OffProduct["nutriments"] = {};
  for (const [k, v] of Object.entries(r.nutrition ?? {})) if (v != null && NUT[k]) nutriments[NUT[k]] = v;
  return {
    code: r.barcode, product_name: r.name, brands: r.brand ?? undefined, nutriments,
    nutriscore_grade: r.nutriscore ?? undefined, nova_group: r.nova ?? undefined,
    ingredients_text: r.ingredients ?? undefined, allergens_tags: r.allergens ?? [], additives_tags: r.additives ?? [],
    image_front_small_url: r.image_url ?? undefined, categories_tags: r.categories_tags ?? [],
    compared_to_category: r.off_category ?? undefined,
    ll_source: r.source === "community" ? "community" : "cache",
  };
}

async function ownProduct(code: string): Promise<OffProduct | null> {
  if (!supabaseConfigured) return null;
  const { data } = await supabase().from("products")
    .select("barcode,name,brand,nutrition,nutriscore,nova,ingredients,allergens,additives,image_url,categories_tags,off_category,source")
    .eq("barcode", code).maybeSingle();
  return data ? rowToProduct(data as ProductRow) : null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : null;
};

export function nutrition(p: OffProduct): NutritionFacts {
  const n = p.nutriments ?? {};
  return {
    energyKcal: num(n["energy-kcal_100g"]),
    fatG: num(n["fat_100g"]),
    saturatedFatG: num(n["saturated-fat_100g"]),
    carbohydrateG: num(n["carbohydrates_100g"]),
    sugarG: num(n["sugars_100g"]),
    fiberG: num(n["fiber_100g"]),
    proteinG: num(n["proteins_100g"]),
    saltG: num(n["salt_100g"]),
  };
}

const strip = (tags?: string[]) => (tags ?? []).map((t) => t.replace(/^\w\w:/, ""));

function meta(p: OffProduct): ProductMeta {
  const grade = p.nutriscore_grade?.toLowerCase();
  return {
    barcode: p.code,
    brand: p.brands?.split(",")[0]?.trim() || null,
    imageUrl: p.image_front_small_url ?? p.image_front_url ?? null,
    nutriscore: grade && "abcde".includes(grade) && grade.length === 1 ? (grade as ProductMeta["nutriscore"]) : null,
    nova: ([1, 2, 3, 4] as const).find((g) => g === Number(p.nova_group)) ?? null,
    servingSize: p.serving_size ?? null,
    servingG: num(p.serving_quantity),
    allergens: strip(p.allergens_tags),
    traces: strip(p.traces_tags),
    offUrl: `${BASE}/product/${p.code}`,
  };
}

export function productName(p: OffProduct) {
  return p.product_name_en?.trim() || p.product_name?.trim() || `Product ${p.code}`;
}

/** Evaluates an Open Food Facts product with the user's rules. Pure, so it re-runs on every rule change. */
export function offToScan(p: OffProduct, rules: RuleProfile, fetchMs = 0): ScanResponse {
  const m = meta(p);
  // Some English texts on Open Food Facts are stubs; use the fuller list.
  const en = p.ingredients_text_en?.trim() ?? "";
  const orig = p.ingredients_text?.trim() ?? "";
  const text = en.length >= orig.length * 0.6 ? en || orig : orig;
  const ingredients = splitIngredients(text);
  const codes = [...new Set([...strip(p.additives_tags).map((c) => c.toUpperCase()), ...findECodes(text)])];
  const nutritionFacts = nutrition(p);
  const v = evaluate(rules, {
    nutrition: nutritionFacts, ingredients, additiveCodes: codes,
    allergens: m.allergens, traces: m.traces, nova: m.nova, nutriscore: m.nutriscore, analysis: p.ingredients_analysis_tags,
  });
  const name = productName(p);
  const extra: string[] = [];
  if (m.nova === 4) extra.push("It is classed as ultra-processed (NOVA 4).");
  if (m.nutriscore) extra.push(`Nutri-Score ${m.nutriscore.toUpperCase()}.`);
  const known = Object.values(nutritionFacts).filter((x) => x != null).length;

  return {
    scanId: `off-${p.code}-${rules.ruleVersion}`,
    state: "COMPLETE",
    productName: name,
    nutrition: nutritionFacts,
    ingredients,
    confidence: { productName: 1, sugar: 1, salt: 1, saturatedFat: 1, ingredients: ingredients.length ? 1 : 0 },
    hitlVerified: false,
    status: v.status,
    triggeredRules: v.triggeredRules,
    additives: v.additives,
    explanation: ruleSummary(name, v.status, v.triggeredRules, extra),
    product: m,
    trace: {
      route: "OPEN_FOOD_FACTS", routeReason: "barcode match · no model needed", modelId: "none", cacheStatus: "MISS",
      ruleVersion: rules.ruleVersion, promptVersion: "-", imageHash: null, itemHash: `ean:${p.code}`,
      cacheMs: 0, llmMs: 0, dbMs: fetchMs, totalMs: fetchMs + 1, promptTokens: 0, completionTokens: 0, costUsd: 0,
      steps: [
        { name: "GUARDRAIL", outcome: `barcode ${p.code} · checksum OK`, ms: 0 },
        { name: "VISION_EXTRACTION", outcome: `skipped · Open Food Facts (${known}/8 nutrients)`, ms: fetchMs },
        { name: "HYBRID_RAG", outcome: `${v.additives.length} additive matches`, ms: 0 },
        { name: "RULE_ENGINE", outcome: `${v.status} · ${v.triggeredRules.length} rules`, ms: 1 },
        { name: "SYNTHESIS", outcome: "rule summary · $0", ms: 0 },
      ],
    },
  };
}

export interface Alternative {
  product: OffProduct;
  status: Status;
  name: string;
}

const categoryCache = new Map<string, OffProduct[]>();

/**
 * Popular products of the same category. Rule-independent, so it is fetched
 * once per category and session (the open search API allows ~10 requests/min).
 */
export async function searchCategory(p: OffProduct, signal?: AbortSignal, country?: string): Promise<OffProduct[]> {
  const category = p.compared_to_category || p.categories_tags?.at(-1);
  if (!category) return [];
  const key = country ? `${country}:${category}` : category;
  const cached = categoryCache.get(key) ?? readSession(key);
  if (cached) return dedupe(cached, p).filter((x) => sameKind(x, p));
  // Products sold where the shopper is; the worldwide list fills in when the country has few.
  const where = country ? `&countries_tags_en=${encodeURIComponent(country)}` : "";
  const url = `${BASE}/api/v2/search?categories_tags=${encodeURIComponent(category)}${where}&fields=${FIELDS}&page_size=40&sort_by=popularity_key`;
  let res = await fetch(url, { signal });
  if (res.status === 503 || res.status === 429) {
    await new Promise((r) => setTimeout(r, 2500));
    res = await fetch(url, { signal });
  }
  if (!res.ok) throw new Error(`search ${res.status}`);
  const body = (await res.json()) as { products?: OffProduct[] };
  // The search API can silently ignore a filter: keep only real members of the category.
  let list = (body.products ?? []).filter((x) => x.categories_tags?.includes(category) || x.compared_to_category === category);
  if (country && list.length < 8) list = [...list, ...(await searchCategory(p, signal).catch(() => []))];
  categoryCache.set(key, list);
  try { sessionStorage.setItem(`off:cat:${key}`, JSON.stringify(list)); } catch { /* quota */ }
  return dedupe(list, p).filter((x) => sameKind(x, p));
}

/**
 * Open data is noisy (a hot sauce tagged as a sweet spread): a swap must share
 * the product's comparison category and most of its category path.
 */
function sameKind(x: OffProduct, p: OffProduct) {
  if (p.compared_to_category && x.compared_to_category && x.compared_to_category !== p.compared_to_category) return false;
  // A swap with a wildly different energy is mislabelled data, not a real alternative.
  const ek = (q: OffProduct) => Number(q.nutriments?.["energy-kcal_100g"] ?? NaN);
  if (ek(p) > 50 && !(ek(x) >= ek(p) * 0.35)) return false;
  const a = new Set(p.categories_tags ?? []);
  const b = x.categories_tags ?? [];
  if (a.size < 2) return true;
  const shared = b.filter((c) => a.has(c)).length;
  return shared / new Set([...a, ...b]).size >= 0.4;
}

function readSession(category: string): OffProduct[] | null {
  try {
    const raw = sessionStorage.getItem(`off:cat:${category}`);
    return raw ? (JSON.parse(raw) as OffProduct[]) : null;
  } catch {
    return null;
  }
}

function dedupe(list: OffProduct[], p: OffProduct): OffProduct[] {
  const seen = new Set<string>([p.code]);
  return list.filter((x) => {
    if (!x.code || seen.has(x.code) || x.nutriments?.["sugars_100g"] == null) return false;
    seen.add(x.code);
    return true;
  });
}

/** Candidates that do better against *your* rules, best first: status, then Nutri-Score. Pure. */
export function rankAlternatives(candidates: OffProduct[], p: OffProduct, rules: RuleProfile, current: Status): Alternative[] {
  const rank: Record<Status, number> = { PASS: 0, WARN: 1, FAIL: 2 };
  return candidates
    .map((x) => ({ product: x, name: productName(x), status: offToScan(x, rules).status ?? "WARN" }))
    .filter((a) => rank[a.status] < rank[current] || (current === "PASS" && a.status === "PASS" && better(a.product, p)))
    .sort((a, b) => rank[a.status] - rank[b.status] || grade(a.product) - grade(b.product))
    .slice(0, 4);
}

const grade = (p: OffProduct) => "abcde".indexOf(p.nutriscore_grade ?? "z") + 1 || 9;
const better = (a: OffProduct, b: OffProduct) => grade(a) < grade(b);

