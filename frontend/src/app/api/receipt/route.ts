import { NextResponse } from "next/server";
import { limited } from "@/lib/server/verify";

/**
 * Reads a Serbian fiscal receipt from its QR link (suf.purs.gov.rs, the Tax
 * Administration's public verification page). The page answers JSON with the
 * store, time, total and every line (name, quantity, unit price, GTIN when the
 * register sends one). Lines are then matched to products:
 *   GTIN → that barcode; otherwise Claude turns "JOG.AB 1,5%MM 1L" into a
 *   search query ("jogurt 1.5%") and the shared product base is searched.
 * Prices from verified receipts go into public.prices (service role).
 */
export const maxDuration = 60;

interface SufItem { name: string; quantity: number; unitPrice: number; totalPrice: number; gtin?: string | null }
interface Suf {
  invoiceRequest?: { businessName?: string; locationName?: string; address?: string; city?: string; taxId?: string; items?: SufItem[] };
  invoiceResult?: { totalAmount?: number; invoiceNumber?: string; sdcTime?: string };
}
interface Norm { index: number; food: boolean; query: string; brand: string; category: string }
interface ProductRow { barcode: string; name: string; brand: string | null; image_url: string | null; scan_count: number; source: string }

export interface ReceiptLine {
  name: string; qty: number; unitPrice: number; total: number;
  food: boolean; query: string;
  match: { barcode: string; name: string; brand: string | null; imageUrl: string | null; via: "gtin" | "search" | "catalog" } | null;
}
export interface ReceiptData {
  invoiceNumber: string; store: string; address: string; taxId: string | null;
  issuedAt: string | null; total: number; lines: ReceiptLine[]; ai: boolean;
}

const sbUrl = () => process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const sbKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

function sb(path: string, init: RequestInit = {}) {
  return fetch(`${sbUrl()}${path}`, {
    ...init,
    headers: { apikey: sbKey()!, Authorization: `Bearer ${sbKey()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
}

const validGtin = (g?: string | null) => !!g && /^\d{8,14}$/.test(g) && !/^0+$/.test(g);

/** Without AI: drop sizes, codes and units so the name works as a search query. */
const plainQuery = (name: string) =>
  name.toLowerCase()
    .replace(/\(.\)\s*$/, "")
    .replace(/\d+([.,]\d+)?\s*(g|gr|kg|ml|l|kom|%)\b/g, " ")
    .replace(/[/*#.,]+/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\s+/g, " ").trim();

async function normalize(names: string[]): Promise<Norm[] | null> {
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
  if (!api) return null;
  try {
    const r = await fetch(`${api}/api/v1/receipts/normalize`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: names.slice(0, 80) }),
      signal: AbortSignal.timeout(40_000), cache: "no-store",
    });
    if (!r.ok) return null;
    return ((await r.json()) as { items: Norm[] }).items;
  } catch {
    return null;
  }
}

async function search(query: string, brand: string): Promise<ProductRow | null> {
  if (!sbUrl() || !sbKey() || query.length < 2) return null;
  const words = `${query} ${brand}`.toLowerCase().replace(/[^\p{L}\p{N}% ]/gu, " ").split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
  if (!words.length) return null;
  // All words first (brand + product), then the product words alone.
  for (const set of [words, query.split(/\s+/).filter((w) => w.length > 1).slice(0, 3)]) {
    const q = encodeURIComponent(set.join(" "));
    const r = await sb(`/rest/v1/products?select=barcode,name,brand,image_url,scan_count,source&name=wfts(simple).${q}&order=scan_count.desc&limit=5`).catch(() => null);
    const rows = r?.ok ? ((await r.json()) as ProductRow[]) : [];
    if (rows.length) return rows.find((x) => x.source === "community") ?? rows[0];
  }
  return null;
}

export async function POST(req: Request) {
  if (limited(req, "receipt", 30)) return NextResponse.json({ code: "RATE_LIMITED" }, { status: 429 });
  const body = await req.json().catch(() => null);
  let url: URL;
  try { url = new URL(String(body?.url ?? "").trim()); } catch { return NextResponse.json({ code: "NOT_A_RECEIPT" }, { status: 400 }); }
  // vl is base64: read it raw, because searchParams would turn its "+" into spaces.
  const rawVl = url.search.match(/[?&]vl=([^&#]+)/)?.[1];
  let vl = "";
  try { vl = rawVl ? decodeURIComponent(rawVl) : ""; } catch { vl = rawVl ?? ""; }
  if (!/^https?:$/.test(url.protocol) || url.hostname !== "suf.purs.gov.rs" || !vl) {
    return NextResponse.json({ code: "NOT_A_RECEIPT" }, { status: 400 });
  }

  const res = await fetch(`https://suf.purs.gov.rs/v/?vl=${encodeURIComponent(vl)}`, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ code: "RECEIPT_UNAVAILABLE" }, { status: 502 });
  const suf = (await res.json().catch(() => null)) as Suf | null;
  const items = suf?.invoiceRequest?.items ?? [];
  if (!suf?.invoiceResult?.invoiceNumber || !items.length) return NextResponse.json({ code: "RECEIPT_EMPTY" }, { status: 422 });

  const norm = await normalize(items.map((i) => i.name));
  const byIndex = new Map((norm ?? []).map((n) => [n.index, n]));

  const lines: ReceiptLine[] = await Promise.all(items.slice(0, 80).map(async (it, i) => {
    const n = byIndex.get(i);
    const food = n ? n.food : true;
    const query = n?.query || plainQuery(it.name);
    let match: ReceiptLine["match"] = null;
    if (validGtin(it.gtin)) match = { barcode: it.gtin!, name: it.name, brand: null, imageUrl: null, via: "gtin" };
    else if (food) {
      const row = await search(query, n?.brand ?? "");
      if (row) match = { barcode: row.barcode, name: row.name, brand: row.brand, imageUrl: row.image_url, via: "search" };
    }
    return { name: it.name.replace(/\s*\(.\)\s*$/, "").trim(), qty: it.quantity, unitPrice: it.unitPrice, total: it.totalPrice, food, query, match };
  }));

  const r = suf.invoiceRequest!;
  const data: ReceiptData = {
    invoiceNumber: suf.invoiceResult.invoiceNumber,
    store: (r.businessName ?? "").trim(),
    address: [r.locationName?.replace(/^\d+-/, ""), r.address?.trim(), r.city?.trim()].filter(Boolean).join(", "),
    taxId: r.taxId ?? null,
    issuedAt: suf.invoiceResult.sdcTime ?? null,
    total: suf.invoiceResult.totalAmount ?? lines.reduce((s, l) => s + l.total, 0),
    lines,
    ai: !!norm,
  };

  // Shelf prices from a verified receipt: one row per line, duplicates ignored.
  if (sbUrl() && sbKey()) {
    const prices = lines.filter((l) => l.food && l.unitPrice > 0).map((l) => ({
      barcode: l.match?.barcode ?? null, name: l.match?.name ?? l.name, store: data.store, store_tax_id: data.taxId,
      unit_price: l.unitPrice, seen_at: data.issuedAt ?? new Date().toISOString(), invoice_number: data.invoiceNumber,
    }));
    if (prices.length) await sb(`/rest/v1/prices?on_conflict=invoice_number,name`, { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(prices) }).catch(() => null);
  }
  return NextResponse.json(data);
}
