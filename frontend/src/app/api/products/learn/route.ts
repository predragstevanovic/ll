import { NextResponse } from "next/server";
import { limited } from "@/lib/server/verify";
import { toProductRow, type OffRaw } from "@/lib/server/products";

/**
 * Every barcode scan grows the product knowledge base. The browser sends only
 * the barcode; the server fetches the product from Open Food Facts itself, so
 * nobody can write made-up data into the base.
 */
const FIELDS = "code,product_name,product_name_en,product_name_sr,brands,categories_tags,compared_to_category,countries_tags,nutriments,nutriscore_grade,nova_group,ingredients_text,allergens_tags,additives_tags,image_front_small_url,image_front_url";

export async function POST(req: Request) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false }, { status: 503 });
  if (limited(req, "learn", 120)) return NextResponse.json({ ok: false }, { status: 429 });

  const body = await req.json().catch(() => null);
  const barcode = String(body?.barcode ?? "").replace(/\D/g, "");
  if (barcode.length < 6 || barcode.length > 14) return NextResponse.json({ ok: false }, { status: 400 });

  const off = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${FIELDS}`, {
    headers: { "User-Agent": "LabelLens/1.0 (food label checker)" },
    cache: "no-store",
  }).catch(() => null);
  if (!off?.ok) return NextResponse.json({ ok: false }, { status: 404 });
  const j = (await off.json().catch(() => null)) as { status?: number; product?: OffRaw } | null;
  if (j?.status !== 1 || !j.product) return NextResponse.json({ ok: false }, { status: 404 });

  const row = toProductRow(j.product, barcode);
  if (!row.name) return NextResponse.json({ ok: false }, { status: 422 });
  const r = await fetch(`${url}/rest/v1/rpc/learn_product`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p: row, is_scan: true }),
    cache: "no-store",
  });
  return NextResponse.json({ ok: r.ok }, { status: r.ok ? 200 : 502 });
}
