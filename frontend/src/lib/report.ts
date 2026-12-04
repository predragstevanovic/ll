"use client";

import { useSyncExternalStore } from "react";
import type { T } from "./i18n";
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
  categoryId: number | null;
  addedAt: number;
}

export interface ReportDraft {
  title: string;
  note: string;
  items: ReportItem[];
  rules: RuleProfile | null;
}

const KEY = "ll-report";
export const MAX_ITEMS = 40;
const EMPTY: ReportDraft = { title: "", note: "", items: [], rules: null };

let cache: ReportDraft | null = null;
const listeners = new Set<() => void>();

function read(): ReportDraft {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    cache = v && Array.isArray(v.items) ? { ...EMPTY, ...v } : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache!;
}

function write(next: ReportDraft) {
  cache = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; cb(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
};

export function useReport(): ReportDraft {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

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
      ? cur.items.map((i) => (i.key === item.key ? { ...item, categoryId: i.categoryId } : i))
      : [...cur.items, item];
    write({ ...cur, items, rules });
    return true;
  },
  remove: (key: string) => { const cur = read(); write({ ...cur, items: cur.items.filter((i) => i.key !== key) }); },
  setCategory: (key: string, categoryId: number | null) => {
    const cur = read();
    write({ ...cur, items: cur.items.map((i) => (i.key === key ? { ...i, categoryId } : i)) });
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
