"use client";

import { useSyncExternalStore } from "react";
import type { Key, T } from "./i18n";

/**
 * The user's own groups for scanned products ("Breakfast", "For the kids"…)
 * plus per-product notes: favourite, custom name, note, group. Stored on this
 * device, keyed by the product's clientHash so it survives rule changes.
 */
export interface Collection { id: string; name: string; color: string }
export interface ScanMeta { col?: string; fav?: boolean; name?: string; note?: string; space?: string }
/** A separate list of scans ("Home shopping", "Work"…). The main one has id "main" and can't be deleted. */
export interface Space {
  id: string; name: string; color: string;
  /** Synced program with more than one member (family list). */
  shared?: boolean;
  /** The signed-in user created it (may share, rename for all, delete). */
  owner?: boolean;
  members?: number;
}
export interface State { collections: Collection[]; meta: Record<string, ScanMeta>; spaces?: Space[]; active?: string }

/** Account sync listens to every local change (see sync.ts). Remote changes are applied with `remote` so they don't echo back. */
export interface CollectionsHook {
  meta(hashes: string[]): void;
  spaces(prev: Space[], next: Space[]): void;
  categories(): void;
}
let hook: CollectionsHook | null = null;
export const setCollectionsHook = (h: CollectionsHook | null) => { hook = h; };

export const MAIN = "main";
export const spaceOf = (m?: ScanMeta) => m?.space ?? MAIN;

export const COLORS = ["#a0f110", "#22c55e", "#0ea5e9", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#64748b"];

const KEY = "ll-collections";
const DEFAULTS = (sr: boolean): Collection[] => [
  { id: "breakfast", name: sr ? "Doručak" : "Breakfast", color: "#f59e0b" },
  { id: "snacks", name: sr ? "Grickalice" : "Snacks", color: "#ef4444" },
  { id: "drinks", name: sr ? "Pića" : "Drinks", color: "#0ea5e9" },
  { id: "kids", name: sr ? "Za decu" : "For the kids", color: "#8b5cf6" },
];

/** True while a starter category still has its original (sr/en) name, so the UI may show it in the current language. */
export const isStarter = (c: Collection) => {
  const sr = DEFAULTS(true).find((d) => d.id === c.id);
  const en = DEFAULTS(false).find((d) => d.id === c.id);
  return !!sr && (c.name === sr.name || c.name === en?.name);
};

const listeners = new Set<() => void>();
let cache: State | null = null;
const EMPTY: State = { collections: [], meta: {}, spaces: [], active: MAIN };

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

function write(next: State, remote = false) {
  const prev = cache;
  cache = next;
  if (!remote && hook && prev) {
    const keys = new Set([...Object.keys(prev.meta), ...Object.keys(next.meta)]);
    const changed = [...keys].filter((k) => prev.meta[k] !== next.meta[k]);
    if (changed.length) hook.meta(changed);
    if ((prev.spaces ?? []) !== (next.spaces ?? [])) hook.spaces(prev.spaces ?? [], next.spaces ?? []);
    if (prev.collections !== next.collections) hook.categories();
  }
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* quota */ }
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { cache = null; cb(); } };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
};

export const subscribeCollections = subscribe;

/** The program that is open right now (falls back to Main if it was deleted). */
export function activeSpace(): string {
  const s = read();
  return s.active && (s.spaces ?? []).some((x) => x.id === s.active) ? s.active : MAIN;
}

/** Starter categories follow the UI language until the user renames them. */
export const localizeCols = (cols: Collection[], t: T) =>
  cols.map((c) => (isStarter(c) ? { ...c, name: t(`rs.def.${c.id}` as Key) } : c));

/** Main + the user's programs, Main named in the UI language. */
export const allSpaces = (spaces: Space[] | undefined, t: T): Space[] => [{ id: MAIN, name: t("rs.mainSpace"), color: "#a0f110" }, ...(spaces ?? [])];

export function useCollections(): State {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

const uid = () => Math.random().toString(36).slice(2, 9);
/** Programs get a UUID so the same id works on the server once the user signs in. */
const pid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${uid()}${uid()}`);

/** Read and replace the whole state; used by account sync (never echoed back to the server). */
export const collectionsState = {
  get: (): State => read(),
  replace: (next: State) => write(next, true),
};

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
    write({ ...s, collections: s.collections.filter((c) => c.id !== id), meta });
  },
  getMeta(hash: string): ScanMeta | undefined {
    return read().meta[hash];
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
  forgetAll(space?: string) {
    const s = read();
    if (!space) { write({ ...s, meta: {} }); return; }
    write({ ...s, meta: Object.fromEntries(Object.entries(s.meta).filter(([, m]) => spaceOf(m) !== space)) });
  },
  addSpace(name: string, color: string): Space | null {
    const s = read();
    const n = name.trim().slice(0, 40);
    const spaces = s.spaces ?? [];
    if (!n || spaces.some((x) => x.name.toLowerCase() === n.toLowerCase())) return null;
    const sp: Space = { id: pid(), name: n, color, owner: true };
    write({ ...s, spaces: [...spaces, sp], active: sp.id });
    return sp;
  },
  updateSpace(id: string, patch: Partial<Omit<Space, "id">>) {
    const s = read();
    write({ ...s, spaces: (s.spaces ?? []).map((x) => (x.id === id ? { ...x, ...patch, name: (patch.name ?? x.name).trim().slice(0, 40) || x.name } : x)) });
  },
  /** Deletes a list; its products move to the main list. */
  removeSpace(id: string) {
    const s = read();
    const meta = Object.fromEntries(Object.entries(s.meta).map(([k, m]) => [k, m.space === id ? { ...m, space: undefined } : m]));
    try { localStorage.removeItem(`ll-report:${id}`); } catch { /* ignore */ }
    write({ ...s, meta, spaces: (s.spaces ?? []).filter((x) => x.id !== id), active: s.active === id ? MAIN : s.active });
  },
  switchSpace(id: string) {
    write({ ...read(), active: id });
  },
  /**
   * A product scanned (or added to the report) lands in the program that is open right now,
   * also when it was in another program before: you find it where you are working.
   */
  claim(hash: string) {
    const s = read();
    const active = activeSpace();
    if (spaceOf(s.meta[hash]) === active) return;
    write({ ...s, meta: { ...s.meta, [hash]: { ...s.meta[hash], space: active === MAIN ? undefined : active } } });
  },
};
