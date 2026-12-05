"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import { useSyncExternalStore } from "react";
import type { OffProduct } from "./off";

/**
 * Offline catalog: Serbian products (Open Food Facts, built by scripts/build-catalog.mjs)
 * kept in IndexedDB, so a barcode gets a verdict instantly and with no signal in the store.
 */
interface CatalogDB extends DBSchema {
  products: { key: string; value: OffProduct };
}

export interface CatalogStatus { state: "none" | "loading" | "ready" | "error"; count: number; version: string | null }

const URL_ = "/catalog/rs.json";
const META = "ll-catalog";
const RECHECK_MS = 3 * 86_400_000;
const listeners = new Set<() => void>();
let status: CatalogStatus = { state: "none", count: 0, version: null };
let dbp: Promise<IDBPDatabase<CatalogDB>> | null = null;
let running: Promise<void> | null = null;

const db = () => (dbp ??= openDB<CatalogDB>("labellens-catalog", 1, { upgrade: (d) => { d.createObjectStore("products", { keyPath: "code" }); } }));

function set(next: Partial<CatalogStatus>) {
  status = { ...status, ...next };
  listeners.forEach((l) => l());
}

function meta(): { version: string | null; count: number; checked: number } {
  try { return { version: null, count: 0, checked: 0, ...JSON.parse(localStorage.getItem(META) ?? "{}") }; } catch { return { version: null, count: 0, checked: 0 }; }
}

if (typeof window !== "undefined") {
  const m = meta();
  if (m.version) status = { state: "ready", count: m.count, version: m.version };
}

export const useCatalog = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status, () => status);

/** Product from the offline catalog, or null. Fast: one IndexedDB read. */
export async function catalogProduct(code: string): Promise<OffProduct | null> {
  if (status.state !== "ready" && status.state !== "loading") return null;
  try { return (await (await db()).get("products", code)) ?? null; } catch { return null; }
}

/** Downloads (or refreshes) the catalog in the background; cheap when nothing changed. */
export function ensureCatalog(force = false): Promise<void> {
  if (typeof window === "undefined" || !navigator.onLine) return Promise.resolve();
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const m = meta();
  if (!force && (conn?.saveData || Date.now() - m.checked < RECHECK_MS)) return Promise.resolve();
  running ??= (async () => {
    if (!m.version) set({ state: "loading" });
    try {
      const res = await fetch(URL_, { cache: "no-cache" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { version: string; products: OffProduct[] };
      if (body.version !== m.version || force) {
        const d = await db();
        const tx = d.transaction("products", "readwrite");
        await tx.store.clear();
        for (const p of body.products) void tx.store.put({ ...p, ll_source: "offline" });
        await tx.done;
      }
      localStorage.setItem(META, JSON.stringify({ version: body.version, count: body.products.length, checked: Date.now() }));
      set({ state: "ready", count: body.products.length, version: body.version });
    } catch {
      set({ state: m.version ? "ready" : "error" });
    } finally {
      running = null;
    }
  })();
  return running;
}

export async function dropCatalog() {
  localStorage.removeItem(META);
  await (await db()).clear("products").catch(() => {});
  set({ state: "none", count: 0, version: null });
}

/** Every catalog product (for matching receipt lines by name); empty when the catalog isn't on the device. */
export async function allCatalogProducts(): Promise<OffProduct[]> {
  await ensureCatalog().catch(() => {});
  if (status.state !== "ready") return [];
  try { return await (await db()).getAll("products"); } catch { return []; }
}
