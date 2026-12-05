"use client";

import { useSyncExternalStore } from "react";
import { pushState } from "./sync";

/** Small account preferences, kept in user_state.settings (synced). */
export interface Settings {
  /** Weekly goal: share of scanned products that fit the rules, 0–100. */
  goal: number;
  /** Opt-in: a short weekly summary by e-mail on Monday morning. */
  weeklyEmail: boolean;
  lang?: string;
  /** Store mode: the phone says each verdict out loud. */
  voice?: boolean;
}

const KEY = "ll-settings";
const DEFAULTS: Settings = { goal: 70, weeklyEmail: false };
const listeners = new Set<() => void>();
let cache: Settings | null = null;

function read(): Settings {
  if (typeof window === "undefined") return DEFAULTS;
  if (cache) return cache;
  try { cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { cache = DEFAULTS; }
  return cache!;
}

function write(next: Settings, remote = false) {
  cache = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
  if (!remote) pushState({ settings: next });
}

export const useSettings = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => DEFAULTS);
export const setSettings = (patch: Partial<Settings>) => write({ ...read(), ...patch });

if (typeof window !== "undefined") {
  window.addEventListener("ll:remote-state", (e) => {
    const s = (e as CustomEvent<{ settings?: Partial<Settings> | null }>).detail?.settings;
    if (s && Object.keys(s).length) write({ ...DEFAULTS, ...s }, true);
  });
  window.addEventListener("ll:wipe", () => { cache = null; localStorage.removeItem(KEY); listeners.forEach((l) => l()); });
}
