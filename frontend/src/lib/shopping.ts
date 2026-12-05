"use client";

import { useSyncExternalStore } from "react";
import { rowToProduct } from "./off";
import { evaluateSubject } from "./subject";
import { supabase, supabaseConfigured } from "./supabase";
import { pushList } from "./sync";
import type { RuleProfile, Status } from "./types";

/**
 * Shopping list per program. Lives on the device; signed in, it is stored in
 * programs.list, so in a shared program the whole family edits one list live.
 */
export interface ShopItem {
  id: string;
  text: string;
  done: boolean;
  /** Set when checked off by scanning, with that product's verdict. */
  barcode?: string;
  status?: Status;
  at: number;
}

const key = (space: string) => `ll-list:${space}`;
const listeners = new Set<() => void>();
const cache = new Map<string, ShopItem[]>();
const EMPTY: ShopItem[] = [];
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Spaces with local edits not yet confirmed by the server (remote copies don't overwrite them). */
const pending = new Set<string>();

function read(space: string): ShopItem[] {
  if (typeof window === "undefined") return EMPTY;
  const hit = cache.get(space);
  if (hit) return hit;
  let list: ShopItem[] = [];
  try { list = JSON.parse(localStorage.getItem(key(space)) ?? "[]"); } catch { /* keep empty */ }
  cache.set(space, list);
  return list;
}

function write(space: string, next: ShopItem[], remote = false) {
  cache.set(space, next);
  localStorage.setItem(key(space), JSON.stringify(next));
  listeners.forEach((l) => l());
  if (remote) return;
  pending.add(space);
  clearTimeout(timers.get(space));
  timers.set(space, setTimeout(() => {
    void pushList(space, next).catch(() => {}).finally(() => pending.delete(space));
  }, 600));
}

export function useShoppingList(space: string): ShopItem[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => read(space), () => EMPTY);
}

const id = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2));

/** "mleko, hleb i jaja" → three items (voice and typed input alike). */
export const splitItems = (text: string) =>
  text.split(/,|;|\n|\s+(?:i|and|und|et|y|e)\s+/i).map((x) => x.trim().replace(/[.!?]+$/, "")).filter((x) => x.length > 1).map((x) => x.slice(0, 80));

export const shopping = {
  get: read,
  add(space: string, texts: string[]) {
    const have = new Set(read(space).filter((x) => !x.done).map((x) => x.text.toLowerCase()));
    const fresh = texts.map((t) => t.trim()).filter((t) => t && !have.has(t.toLowerCase()));
    if (fresh.length) write(space, [...read(space), ...fresh.map((text) => ({ id: id(), text, done: false, at: Date.now() }))]);
    return fresh.length;
  },
  toggle(space: string, itemId: string) { write(space, read(space).map((x) => (x.id === itemId ? { ...x, done: !x.done } : x))); },
  remove(space: string, itemId: string) { write(space, read(space).filter((x) => x.id !== itemId)); },
  clearDone(space: string) { write(space, read(space).filter((x) => !x.done)); },
  /**
   * In the store: a scanned product that matches an open item checks it off
   * and records its verdict. Returns the item, so the app can warn on a red one.
   */
  checkOff(space: string, productName: string, barcode: string | undefined, status: Status): ShopItem | null {
    const words = new Set(norm(productName));
    const hit = read(space).find((x) => !x.done && norm(x.text).some((w) => words.has(w)));
    if (!hit) return null;
    const next = { ...hit, done: status !== "FAIL", barcode, status };
    write(space, read(space).map((x) => (x.id === hit.id ? next : x)));
    return next;
  },
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj").split(/[^a-z0-9]+/).filter((w) => w.length > 2);

if (typeof window !== "undefined") {
  window.addEventListener("ll:remote-list", (e) => {
    const { space, list } = (e as CustomEvent<{ space: string; list: ShopItem[] }>).detail;
    if (pending.has(space)) return;
    // First sign-in: an empty server list doesn't erase the device's list (it is sent up instead).
    if (!list.length && read(space).length) { write(space, read(space)); return; }
    if (JSON.stringify(list) !== JSON.stringify(read(space))) write(space, list, true);
  });
  window.addEventListener("ll:wipe", () => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("ll-list:")) localStorage.removeItem(k);
    cache.clear();
    listeners.forEach((l) => l());
  });
}

export interface Suggestion { barcode: string; name: string; brand: string | null; status: Status; price: number | null; store: string | null }

/**
 * Products for a list item, best for the user's rules first: from the
 * LabelLens product base, with the latest shelf price seen on a receipt.
 */
export async function suggest(text: string, rules: RuleProfile): Promise<Suggestion[]> {
  if (!supabaseConfigured) return [];
  const words = norm(text).slice(0, 3);
  if (!words.length) return [];
  const { data } = await supabase().from("products")
    .select("barcode,name,brand,nutrition,nutriscore,nova,ingredients,allergens,additives,image_url,categories_tags,off_category,source")
    .textSearch("name", words.join(" & "), { config: "simple" })
    .order("scan_count", { ascending: false }).limit(12);
  const rows = (data ?? []) as Parameters<typeof rowToProduct>[0][];
  if (!rows.length) return [];
  const { data: prices } = await supabase().from("latest_prices").select("barcode,unit_price,store").in("barcode", rows.map((r) => r.barcode));
  const price = new Map<string, { unit_price: number; store: string | null }>();
  for (const p of (prices ?? []) as { barcode: string; unit_price: number; store: string | null }[]) {
    const old = price.get(p.barcode);
    if (!old || p.unit_price < old.unit_price) price.set(p.barcode, p);
  }
  const rank: Record<Status, number> = { PASS: 0, WARN: 1, FAIL: 2 };
  return rows.map((r) => {
    const v = evaluateSubject({ kind: "off", product: rowToProduct(r), fetchMs: 0 }, rules);
    const p = price.get(r.barcode);
    return { barcode: r.barcode, name: r.name, brand: r.brand, status: (v.status ?? "WARN") as Status, price: p?.unit_price ?? null, store: p?.store ?? null };
  }).sort((a, b) => rank[a.status] - rank[b.status] || (a.price ?? 1e9) - (b.price ?? 1e9)).slice(0, 5);
}
