/** Open Food Facts product → row for public.products (see migrations 004/005). */
export interface OffRaw {
  code?: string;
  product_name?: string; product_name_en?: string; product_name_sr?: string;
  brands?: string;
  categories_tags?: string[];
  compared_to_category?: string;
  countries_tags?: string[];
  nutriments?: Record<string, number | string | undefined>;
  nutriscore_grade?: string;
  nova_group?: number;
  ingredients_text?: string;
  allergens_tags?: string[];
  additives_tags?: string[];
  image_front_small_url?: string;
  image_front_url?: string;
}

const num = (v: unknown) => {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

export function toProductRow(p: OffRaw, barcode: string) {
  const n = p.nutriments ?? {};
  const nutrition = {
    energyKcal: num(n["energy-kcal_100g"]),
    fatG: num(n["fat_100g"]),
    saturatedFatG: num(n["saturated-fat_100g"]),
    carbohydrateG: num(n["carbohydrates_100g"]),
    sugarG: num(n["sugars_100g"]),
    fiberG: num(n["fiber_100g"]),
    proteinG: num(n["proteins_100g"]),
    saltG: num(n["salt_100g"]),
  };
  const f = (v: number | null, scale: number) => (v == null ? 0 : Math.max(0, Math.min(1, v / scale)));
  const features = [
    f(nutrition.energyKcal, 900), f(nutrition.fatG, 100), f(nutrition.saturatedFatG, 100), f(nutrition.carbohydrateG, 100),
    f(nutrition.sugarG, 100), f(nutrition.fiberG, 100), f(nutrition.proteinG, 100), f(nutrition.saltG, 10),
  ].map((x) => Math.round(x * 10000) / 10000);
  const grade = (p.nutriscore_grade ?? "").toLowerCase();
  const name = (p.product_name_sr || p.product_name || p.product_name_en || "").trim().slice(0, 200);
  return {
    barcode,
    name,
    brand: p.brands?.split(",")[0]?.trim().slice(0, 120) || null,
    off_category: p.compared_to_category ?? p.categories_tags?.at(-1) ?? null,
    categories_tags: (p.categories_tags ?? []).slice(0, 40),
    countries: (p.countries_tags ?? []).slice(0, 40),
    nutrition,
    nutriscore: /^[a-e]$/.test(grade) ? grade : null,
    nova: p.nova_group && p.nova_group >= 1 && p.nova_group <= 4 ? p.nova_group : null,
    ingredients: p.ingredients_text?.slice(0, 4000) ?? null,
    allergens: (p.allergens_tags ?? []).slice(0, 30),
    additives: (p.additives_tags ?? []).slice(0, 60),
    image_url: p.image_front_small_url ?? p.image_front_url ?? null,
    features,
  };
}
