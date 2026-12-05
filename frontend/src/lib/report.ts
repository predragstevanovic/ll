"use client";

import { useSyncExternalStore } from "react";
import { MAIN, activeSpace, collections, subscribeCollections } from "./collections";
import { getCountry } from "./country";
import type { T } from "./i18n";
import { fetchProduct, rankAlternatives, searchCategory } from "./off";
import { ruleText } from "./ruleText";
import type { NutritionFacts, RuleProfile, ScanView, Status, TriggeredRule } from "./types";

/** One product on a report: a frozen snapshot of the verdict when it was added. */
export interface ReportItem {
  key: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  imageUrl: string | null;
  status: Status;
  nutrition: NutritionFacts;
  nutriscore: string | null;
  nova: number | null;
  hits: TriggeredRule[];
  /** Legacy team category (admin table); new reports use the user's own categories. */
  categoryId: number | null;
  /** The scan's clientHash: links the item to its category in Recent scans. */
  hash?: string;
  /** Category for items without a hash (set on the report page). */
  col?: string | null;
  /** Category frozen into a saved report, so the read-only view shows it. */
  cat?: { name: string; color: string } | null;
  addedAt: number;
  /** Better product from the same category, found on demand for WARN/FAIL items. */
  swap?: Swap | null;
}

export interface Swap {
  name: string;
  barcode: string;
  status: Status;
  imageUrl: string | null;
  nutriscore: string | null;
}

export interface ReportDraft {
  title: string;
  note: string;
  items: ReportItem[];
  rules: RuleProfile | null;
}

/** One draft per program: Main keeps the original key, others get `ll-report:<id>`. */
const KEY = "ll-report";
export const MAX_ITEMS = 40;
const EMPTY: ReportDraft = { title: "", note: "", items: [], rules: null };
const keyFor = (space: string) => (space === MAIN ? KEY : `${KEY}:${space}`);

const caches = new Map<string, ReportDraft>();
const listeners = new Set<() => void>();

function readKey(k: string): ReportDraft {
  const hit = caches.get(k);
  if (hit) return hit;
  let v = EMPTY;
  try {
    const raw = JSON.parse(localStorage.getItem(k) ?? "null");
    if (raw && Array.isArray(raw.items)) v = { ...EMPTY, ...raw };
  } catch { /* corrupt: start empty */ }
  caches.set(k, v);
  return v;
}

const read = () => readKey(keyFor(activeSpace()));

/** Account sync: told which program's report changed locally. */
let hook: ((space: string) => void) | null = null;
export const setReportHook = (h: ((space: string) => void) | null) => { hook = h; };

function writeKey(space: string, next: ReportDraft, remote = false) {
  const k = keyFor(space);
  caches.set(k, next);
  try { localStorage.setItem(k, JSON.stringify(next)); } catch { /* quota */ }
  listeners.forEach((l) => l());
  if (!remote) hook?.(space);
}

function write(next: ReportDraft) {
  writeKey(activeSpace(), next);
}

/** Any program's report draft, read or replaced from the server (no echo). */
export const reportStore = {
  get: (space: string) => readKey(keyFor(space)),
  replace: (space: string, d: ReportDraft | null) => writeKey(space, d && Array.isArray(d.items) ? { ...EMPTY, ...d } : EMPTY, true),
  drop: (space: string) => { const k = keyFor(space); caches.delete(k); try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const off = subscribeCollections(cb); // switching program switches the report
  const onStorage = (e: StorageEvent) => { if (e.key?.startsWith(KEY)) { caches.delete(e.key); cb(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); off(); window.removeEventListener("storage", onStorage); };
};

/** The open program's report. */
export function useReport(): ReportDraft {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** How many products each program's report holds (for the program picker). */
export const reportCount = (space: string) => readKey(keyFor(space)).items.length;

export const itemKey = (scan: ScanView) => scan.product?.barcode ?? scan.scanId ?? scan.clientHash;

export function toItem(scan: ScanView): ReportItem {
  return {
    key: itemKey(scan),
    name: scan.productName ?? "—",
    brand: scan.product?.brand ?? null,
    barcode: scan.product?.barcode ?? null,
    imageUrl: scan.product?.imageUrl ?? scan.thumbnail ?? null,
    status: scan.status ?? "WARN",
    nutrition: scan.nutrition,
    nutriscore: scan.product?.nutriscore ?? null,
    nova: scan.product?.nova ?? null,
    hits: scan.triggeredRules.filter((r) => r.severity !== "PASS"),
    categoryId: null,
    hash: scan.clientHash,
    addedAt: Date.now(),
  };
}

export const report = {
  has: (key: string) => read().items.some((i) => i.key === key),
  /** Adds or refreshes a product; returns false when the report is full. */
  add(scan: ScanView, rules: RuleProfile): boolean {
    const cur = read();
    const item = toItem(scan);
    const existing = cur.items.find((i) => i.key === item.key);
    if (!existing && cur.items.length >= MAX_ITEMS) return false;
    const items = existing
      ? cur.items.map((i) => (i.key === item.key ? { ...item, categoryId: i.categoryId, col: i.col } : i))
      : [...cur.items, item];
    write({ ...cur, items, rules });
    // The report belongs to the open program: the product goes into that program's list too.
    if (item.hash) collections.claim(item.hash);
    return true;
  },
  remove: (key: string) => { const cur = read(); write({ ...cur, items: cur.items.filter((i) => i.key !== key) }); },
  setCol: (key: string, col: string | null) => {
    const cur = read();
    write({ ...cur, items: cur.items.map((i) => (i.key === key ? { ...i, col } : i)) });
  },
  setSwap: (key: string, swap: Swap | null) => {
    const cur = read();
    write({ ...cur, items: cur.items.map((i) => (i.key === key ? { ...i, swap } : i)) });
  },
  addMany(scans: ScanView[], rules: RuleProfile): number {
    let n = 0;
    for (const s of scans) if (s.status && !report.has(itemKey(s)) && report.add(s, rules)) n++;
    return n;
  },
  patch: (p: Partial<ReportDraft>) => write({ ...read(), ...p }),
  load: (d: ReportDraft) => write({ ...EMPTY, ...d }),
  clear: () => write(EMPTY),
};

const ORDER: Record<Status, number> = { FAIL: 0, WARN: 1, PASS: 2 };
export const byVerdict = (a: ReportItem, b: ReportItem) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name);

/** Most common problems across the products, e.g. "salt: 3 products". */
export function topIssues(items: ReportItem[], t: T, limit = 3) {
  const count = new Map<string, number>();
  for (const it of items) {
    const seen = new Set<string>();
    for (const h of it.hits) {
      const label = h.ruleId.startsWith("MAX_") ? t(`nut.${h.ruleId}` as Parameters<T>[0]) : ruleText(h, t);
      if (!seen.has(label)) { seen.add(label); count.set(label, (count.get(label) ?? 0) + 1); }
    }
  }
  return [...count.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/**
 * The report's conclusion, built only from the verdicts: what to buy, what to
 * limit, what to avoid and why. Deterministic and localised, no model.
 */
export function conclusion(items: ReportItem[], t: T): { headline: string; buy: string[]; limit: string[]; avoid: string[]; issues: string } {
  const pick = (s: Status) => items.filter((i) => i.status === s);
  const why = (i: ReportItem) => {
    const reasons = [...new Set(i.hits.filter((h) => h.severity === i.status).map((h) => ruleText(h, t)))].slice(0, 3);
    return reasons.length ? `${i.name}: ${reasons.join("; ").toLowerCase()}` : i.name;
  };
  const pass = pick("PASS"), warn = pick("WARN"), fail = pick("FAIL");
  const headline = t("rep.headline", { n: items.length, p: pass.length, w: warn.length, f: fail.length });
  const top = topIssues(items, t);
  const issues = top.length ? t("rep.issues", { x: top.map(([k, n]) => t("rep.issueN", { k, n })).join(", ") }) : "";
  return { headline, buy: pass.map((i) => i.name), limit: warn.map(why), avoid: fail.map(why), issues };
}

/**
 * 0–100 per product, always consistent with its verdict: fits 80–100,
 * borderline 45–75, avoid 0–40. Each extra problem lowers it inside the band.
 */
export function itemScore(i: ReportItem) {
  const fails = i.hits.filter((h) => h.severity === "FAIL").length;
  const warns = i.hits.filter((h) => h.severity === "WARN").length;
  if (i.status === "FAIL") return Math.max(0, 40 - 12 * Math.max(0, fails - 1) - 4 * warns);
  if (i.status === "WARN") return Math.max(45, 75 - 10 * Math.max(0, warns - 1));
  return Math.max(80, 100 - 5 * warns);
}

/** The basket score: mean of the product scores. */
export function basketScore(items: ReportItem[]) {
  if (!items.length) return 0;
  return Math.round(items.reduce((s, i) => s + itemScore(i), 0) / items.length);
}

export const scoreTier = (n: number) => (n >= 80 ? "great" : n >= 60 ? "good" : n >= 40 ? "fair" : "poor");

/**
 * Best swap for a product, judged by the report's rules: same category,
 * sold in the shopper's country first. null when nothing does better.
 */
export async function findSwap(item: ReportItem, rules: RuleProfile): Promise<Swap | null> {
  if (!item.barcode) return null;
  const product = await fetchProduct(item.barcode);
  const candidates = await searchCategory(product, undefined, getCountry().off);
  const best = rankAlternatives(candidates, product, rules, item.status)[0];
  if (!best) return null;
  return {
    name: best.name,
    barcode: best.product.code,
    status: best.status,
    imageUrl: best.product.image_front_small_url ?? best.product.image_front_url ?? null,
    nutriscore: best.product.nutriscore_grade && /^[a-e]$/.test(best.product.nutriscore_grade) ? best.product.nutriscore_grade : null,
  };
}

/** Spreadsheet export (semicolon-separated, opens directly in Excel with EU locale). */
export function toCsv(items: ReportItem[], t: T, categoryName: (item: ReportItem) => string) {
  const head = ["name", "brand", "barcode", "category", "verdict", "score", "sugar_g", "salt_g", "fat_g", "saturates_g", "kcal", "reasons", "swap"];
  const esc = (v: unknown) => {
    const x = v == null ? "" : String(v);
    return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const rows = items.map((i) => [
    i.name, i.brand, i.barcode, categoryName(i), i.status, itemScore(i),
    i.nutrition.sugarG, i.nutrition.saltG, i.nutrition.fatG, i.nutrition.saturatedFatG, i.nutrition.energyKcal,
    [...new Set(i.hits.map((h) => ruleText(h, t)))].join(" | "), i.swap?.name ?? "",
  ].map(esc).join(";"));
  return "﻿" + [head.join(";"), ...rows].join("\n");
}
