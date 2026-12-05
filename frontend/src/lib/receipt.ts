"use client";

import type { ReceiptData, ReceiptLine } from "@/app/api/receipt/route";
import { allCatalogProducts } from "./catalog";
import { fetchProduct, productName, type OffProduct } from "./off";
import { itemScore, toItem } from "./report";
import { evaluateSubject } from "./subject";
import { supabase, supabaseConfigured } from "./supabase";
import type { RuleProfile, ScanView, Status } from "./types";

export type { ReceiptData, ReceiptLine };

/** QR links printed on Serbian fiscal receipts. */
export const isReceiptUrl = (v: string) => /^https?:\/\/suf\.purs\.gov\.rs\/v\/?\?vl=./i.test(v.trim());

/** The receipt link inside any pasted text (a message, a note), always https; or null. */
export function extractReceiptUrl(text: string): string | null {
  const m = text.match(/https?:\/\/suf\.purs\.gov\.rs\/v\/?\?vl=[^\s"'<>]+/i);
  return m ? m[0].replace(/^http:/i, "https:") : null;
}

export class ReceiptError extends Error {
  constructor(public code: string) { super(code); }
}

export async function readReceipt(url: string): Promise<ReceiptData> {
  const r = await fetch("/api/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: extractReceiptUrl(url) ?? url }) }).catch(() => null);
  if (!r) throw new ReceiptError("NETWORK");
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ReceiptError(body.code ?? "RECEIPT_UNAVAILABLE");
  return body as ReceiptData;
}

export interface BasketLine extends ReceiptLine {
  product?: OffProduct;
  view?: ScanView;
  status?: Status;
  score?: number;
}

export interface Basket {
  lines: BasketLine[];
  /** Spend per verdict, in the receipt's currency (RSD). */
  spend: Record<Status | "other" | "unknown", number>;
  /** 0–100: product scores weighted by what was spent on each. */
  score: number;
  worst: BasketLine | null;
  matched: number;
  food: number;
}

const fold = (s: string) => toLatin(s).toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const STOP = new Set(["kom", "kg", "gr", "ml", "pak", "pet", "kut", "fl", "kesa", "lim", "tp", "sz", "pvc", "sa", "za"]);
const words = (s: string) =>
  fold(s).replace(/\d+([.,]\d+)?\s*(g|gr|kg|ml|l|kom|%)(?![a-z])/g, " ").split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !STOP.has(w));
/** "JOG" on a receipt is "jogurt" on the pack: abbreviations match by prefix. */
const same = (a: string, b: string) => (a.length >= 3 && b.length >= 3 ? a.startsWith(b) || b.startsWith(a) : a === b);

let catIndex: Promise<{ p: OffProduct; w: string[] }[]> | null = null;
const catalogIndex = () => (catIndex ??= allCatalogProducts().then((all) => {
  const idx = all.map((p) => ({ p, w: words(`${p.product_name ?? ""} ${p.brands ?? ""}`) })).filter((x) => x.w.length);
  if (!idx.length) catIndex = null; // not on the device yet: try again next receipt
  return idx;
}));

/** Best catalog product for a receipt line: its first word (the product type) must match, and most of the rest. */
function bestMatch(name: string, index: { p: OffProduct; w: string[] }[]): OffProduct | null {
  const q = [...new Set(words(name))].slice(0, 6);
  if (!q.length) return null;
  let best: OffProduct | null = null, bestScore = 0;
  for (const it of index) {
    if (!it.w.some((w) => same(w, q[0]))) continue;
    const hit = q.filter((t) => it.w.some((w) => same(w, t))).length;
    if (hit < Math.min(2, q.length) || hit / q.length < 0.5) continue;
    const score = hit / q.length - it.w.length * 0.004;
    if (score > bestScore) { bestScore = score; best = it.p; }
  }
  return best;
}

/** Lines the server couldn't place are looked up in the offline catalog on the device (free, no AI). */
export async function matchFromCatalog(data: ReceiptData): Promise<ReceiptData> {
  if (!data.lines.some((l) => l.food && !l.match)) return data;
  const index = await catalogIndex().catch(() => []);
  if (!index.length) return data;
  return {
    ...data,
    lines: data.lines.map((l) => {
      if (!l.food || l.match) return l;
      const p = bestMatch(l.name, index);
      return p ? { ...l, match: { barcode: p.code, name: productName(p), brand: p.brands?.split(",")[0]?.trim() ?? null, imageUrl: p.image_front_small_url ?? null, via: "catalog" as const } } : l;
    }),
  };
}

/** Loads the matched products (4 at a time) so each line gets a verdict. */
export async function loadProducts(data: ReceiptData, onProgress?: (done: number, total: number) => void): Promise<Map<string, OffProduct>> {
  const codes = [...new Set(data.lines.map((l) => l.match?.barcode).filter((c): c is string => !!c))];
  const out = new Map<string, OffProduct>();
  let done = 0;
  const queue = [...codes];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let code = queue.shift(); code; code = queue.shift()) {
      const p = await fetchProduct(code).catch(() => null);
      if (p) out.set(code, p);
      onProgress?.(++done, codes.length);
    }
  }));
  return out;
}

/** Pure: re-runs on every rule change. */
export function basketOf(data: ReceiptData, products: Map<string, OffProduct>, rules: RuleProfile): Basket {
  const spend = { PASS: 0, WARN: 0, FAIL: 0, other: 0, unknown: 0 };
  let weighted = 0, weight = 0, matched = 0, food = 0;
  const lines: BasketLine[] = data.lines.map((l) => {
    if (!l.food) { spend.other += l.total; return l; }
    food++;
    const product = l.match ? products.get(l.match.barcode) : undefined;
    if (!product) { spend.unknown += l.total; return l; }
    matched++;
    const view = evaluateSubject({ kind: "off", product, fetchMs: 0 }, rules);
    const status = view.status ?? "WARN";
    const score = itemScore(toItem(view));
    spend[status] += l.total;
    weighted += score * Math.max(l.total, 1);
    weight += Math.max(l.total, 1);
    return { ...l, product, view, status, score };
  });
  const worst = lines.filter((l) => l.status === "FAIL").sort((a, b) => b.total - a.total)[0] ?? null;
  return { lines, spend, score: weight ? Math.round(weighted / weight) : 0, worst, matched, food };
}

/** Signed in: the receipt is kept with the account (and the open program, so family members see it). */
export async function saveReceipt(data: ReceiptData, basket: Basket, programId: string | null) {
  if (!supabaseConfigured) return;
  const { data: s } = await supabase().auth.getSession();
  if (!s.session) return;
  await supabase().from("receipts").upsert({
    user_id: s.session.user.id,
    program_id: programId,
    invoice_number: data.invoiceNumber,
    store: data.store, store_tax_id: data.taxId, address: data.address,
    issued_at: data.issuedAt, total: data.total,
    items: basket.lines.map((l) => ({ name: l.name, qty: l.qty, unitPrice: l.unitPrice, total: l.total, food: l.food, barcode: l.match?.barcode ?? null, status: l.status ?? null })),
    summary: { score: basket.score, spend: basket.spend, matched: basket.matched, food: basket.food },
  }, { onConflict: "user_id,invoice_number" });
}

const CYR: Record<string, string> = {
  А: "A", Б: "B", В: "V", Г: "G", Д: "D", Ђ: "Đ", Е: "E", Ж: "Ž", З: "Z", И: "I", Ј: "J", К: "K", Л: "L", Љ: "Lj", М: "M", Н: "N", Њ: "Nj",
  О: "O", П: "P", Р: "R", С: "S", Т: "T", Ћ: "Ć", У: "U", Ф: "F", Х: "H", Ц: "C", Ч: "Č", Џ: "Dž", Ш: "Š",
};

/** Receipts mix Cyrillic and Latin; the app shows Latin. */
export function toLatin(s: string) {
  return s.replace(/[Ѐ-ӿ]/g, (ch) => {
    const up = CYR[ch];
    if (up) return up;
    const low = CYR[ch.toUpperCase()];
    return low ? low.toLowerCase() : ch;
  });
}
