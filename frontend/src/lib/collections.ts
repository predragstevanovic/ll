"use client";

import { useSyncExternalStore } from "react";

/**
 * The user's own groups for scanned products ("Breakfast", "For the kids"…)
 * plus per-product notes: favourite, custom name, note, group. Stored on this
 * device, keyed by the product's clientHash so it survives rule changes.
 */
export interface Collection { id: string; name: string; color: string }
export interface ScanMeta { col?: string; fav?: boolean; name?: string; note?: string }
interface State { collections: Collection[]; meta: Record<string, ScanMeta> }

export const COLORS = ["#a0f110", "#22c55e", "#0ea5e9", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#64748b"];

const KEY = "ll-collections";
const DEFAULTS = (sr: boolean): Collection[] => [
  { id: "breakfast", name: sr ? "Doručak" : "Breakfast", color: "#f59e0b" },
  { id: "snacks", name: sr ? "Grickalice" : "Snacks", color: "#ef4444" },
  { id: "drinks", name: sr ? "Pića" : "Drinks", color: "#0ea5e9" },
  { id: "kids", name: sr ? "Za decu" : "For the kids", color: "#8b5cf6" },
];

const listeners = new Set<() => void>();
let cache: State | null = null;
const EMPTY: State = { collections: [], meta: {} };

function read(): State {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) cache = JSON.parse(raw) as State;
  } catch { /* corrupt: start over */ }
  if (!cache) {
    const sr = (localStorage.getItem("ll-lang") ?? navigator.language).startsWith("sr");
    cache = { collections: DEFAULTS(sr), meta: {} };
  }
  return cache;
}

function write(next: State) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* quota */ }
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; cb(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
};

export function useCollections(): State {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

const uid = () => Math.random().toString(36).slice(2, 9);

export const collections = {
  add(name: string, color: string): Collection | null {
    const s = read();
    const n = name.trim().slice(0, 40);
    if (!n || s.collections.some((c) => c.name.toLowerCase() === n.toLowerCase())) return null;
    const c = { id: uid(), name: n, color };
    write({ ...s, collections: [...s.collections, c] });
    return c;
  },
  update(id: string, patch: Partial<Omit<Collection, "id">>) {
    const s = read();
    write({ ...s, collections: s.collections.map((c) => (c.id === id ? { ...c, ...patch, name: (patch.name ?? c.name).trim().slice(0, 40) || c.name } : c)) });
  },
  remove(id: string) {
    const s = read();
    const meta = Object.fromEntries(Object.entries(s.meta).map(([k, m]) => [k, m.col === id ? { ...m, col: undefined } : m]));
    write({ collections: s.collections.filter((c) => c.id !== id), meta });
  },
  setMeta(hashes: string[], patch: ScanMeta) {
    const s = read();
    const meta = { ...s.meta };
    for (const h of hashes) meta[h] = { ...meta[h], ...patch };
    write({ ...s, meta });
  },
  forget(hashes: string[]) {
    const s = read();
    const meta = { ...s.meta };
    for (const h of hashes) delete meta[h];
    write({ ...s, meta });
  },
  forgetAll() {
    write({ ...read(), meta: {} });
  },
};
