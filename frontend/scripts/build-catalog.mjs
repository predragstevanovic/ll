// Builds public/catalog/rs.json: Serbian products from Open Food Facts (ODbL),
// so the app can answer a barcode instantly and with no signal in the store.
// Run: node scripts/build-catalog.mjs   (about a minute; respects the API's pace)
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const API = "https://search.openfoodfacts.org/search";
const UA = "LabelLens/1.0 (offline catalog builder)";
const FIELDS = [
  "code", "product_name", "brands", "image_front_small_url", "nutriments", "ingredients_text", "allergens_tags",
  "traces_tags", "additives_tags", "nutriscore_grade", "nova_group", "categories_tags", "serving_size",
  "serving_quantity", "ingredients_analysis_tags",
].join(",");
const NUT = ["energy-kcal_100g", "fat_100g", "saturated-fat_100g", "carbohydrates_100g", "sugars_100g", "fiber_100g", "proteins_100g", "salt_100g"];
const LIMIT = Number(process.env.CATALOG_LIMIT ?? 9000);
const PAGE = 100;

const strip = (v) => (Array.isArray(v) ? v.join(", ") : v ?? "").replace(/\b[a-z]{2}:/g, "").trim();
const tags = (v) => (Array.isArray(v) && v.length ? v : undefined);

function compact(p) {
  const n = {};
  for (const k of NUT) { const v = Number(p.nutriments?.[k]); if (Number.isFinite(v)) n[k] = Math.round(v * 100) / 100; }
  const name = strip(p.product_name);
  if (!name || Object.keys(n).length < 3) return null; // nothing to judge
  return {
    code: p.code,
    product_name: name,
    brands: strip(p.brands).split(",")[0]?.trim() || undefined,
    image_front_small_url: p.image_front_small_url || undefined,
    nutriments: n,
    ingredients_text: p.ingredients_text?.slice(0, 1500) || undefined,
    allergens_tags: tags(p.allergens_tags), traces_tags: tags(p.traces_tags), additives_tags: tags(p.additives_tags),
    nutriscore_grade: /^[a-e]$/.test(p.nutriscore_grade ?? "") ? p.nutriscore_grade : undefined,
    nova_group: p.nova_group || undefined,
    categories_tags: tags(p.categories_tags),
    serving_size: p.serving_size || undefined,
    serving_quantity: Number(p.serving_quantity) || undefined,
    ingredients_analysis_tags: tags(p.ingredients_analysis_tags),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = new Map();
for (let page = 1; out.size < LIMIT; page++) {
  const qs = new URLSearchParams({ q: 'code:860* OR countries:"en:serbia"', page: String(page), page_size: String(PAGE), sort_by: "-unique_scans_n", fields: FIELDS });
  let body;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}?${qs}`, { headers: { "User-Agent": UA } });
    if (res.ok) { body = await res.json(); break; }
    if (attempt === 3) throw new Error(`search failed: ${res.status}`);
    await sleep(3000 * (attempt + 1));
  }
  const hits = body.hits ?? [];
  for (const h of hits) { const c = compact(h); if (c && !out.has(c.code)) out.set(c.code, c); }
  process.stdout.write(`\rpage ${page}/${body.page_count}  kept ${out.size}`);
  if (!hits.length || page >= body.page_count) break;
  await sleep(700);
}
const products = [...out.values()].slice(0, LIMIT);
const json = JSON.stringify({ version: new Date().toISOString().slice(0, 10), source: "Open Food Facts (ODbL)", products });
mkdirSync(new URL("../public/catalog/", import.meta.url), { recursive: true });
writeFileSync(new URL("../public/catalog/rs.json", import.meta.url), json);
console.log(`\n${products.length} products, ${(json.length / 1e6).toFixed(1)} MB, ${(gzipSync(json).length / 1e6).toFixed(1)} MB gzipped`);
