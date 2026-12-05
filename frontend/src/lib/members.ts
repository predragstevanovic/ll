"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_RULES, normalizeRules } from "./rules";
import { pushState } from "./sync";
import type { RuleProfile } from "./types";

/**
 * Household members, each with their own health profile. One scan shows a
 * verdict per person ("fine for Mila, not for grandpa: salt"). Stored on the
 * device and, signed in, in user_state.members (synced to every device).
 */
export interface Member { id: string; name: string; template: TemplateId; rules: RuleProfile }

export type TemplateId = (typeof TEMPLATES)[number]["id"];

/**
 * Medical starting points. Values follow common dietary guidance (WHO salt and
 * sugar, EU "low" claims of Reg. 1924/2006); they are a starting point, not advice.
 */
export const TEMPLATES = [
  { id: "none", patch: {} },
  { id: "diabetes", patch: { maxSugarPer100g: 5, maxSatFatPer100g: 5, maxNutriScore: "c" } },
  { id: "hypertension", patch: { maxSaltPer100g: 0.3, avoid: ["msg"] } },
  { id: "heart", patch: { maxSugarPer100g: 15, maxSaltPer100g: 0.6, maxSatFatPer100g: 1.5, maxFatPer100g: 17.5, avoid: ["palm-oil"] } },
  { id: "celiac", patch: { allergens: ["gluten"], dietaryTags: ["GLUTEN_FREE"] } },
  { id: "lactose", patch: { dietaryTags: ["LACTOSE_FREE"] } },
  { id: "pregnancy", patch: { avoid: ["alcohol", "caffeine"], excludedIngredients: ["raw milk", "sirovo mleko", "quinine", "kinin"] } },
  { id: "kids", patch: { maxSugarPer100g: 10, maxSaltPer100g: 0.5, avoid: ["caffeine", "sweeteners", "alcohol"], maxNutriScore: "c" } },
  { id: "kidney", patch: { maxSaltPer100g: 0.3, excludedIngredients: ["e338", "e339", "e340", "e341", "e343", "e450", "e451", "e452", "phosphate", "fosfat"] } },
  { id: "pku", patch: { excludedIngredients: ["aspartame", "aspartam", "e951", "e962"] } },
] as const satisfies readonly { id: string; patch: Partial<RuleProfile> }[];

export const rulesFor = (template: TemplateId): RuleProfile =>
  normalizeRules({ ...DEFAULT_RULES, ...(TEMPLATES.find((t) => t.id === template)?.patch as Partial<RuleProfile>) });

const KEY = "ll-members";
const listeners = new Set<() => void>();
let cache: Member[] | null = null;
const EMPTY: Member[] = [];

function read(): Member[] {
  if (typeof window === "undefined") return EMPTY;
  if (cache) return cache;
  try { cache = (JSON.parse(localStorage.getItem(KEY) ?? "[]") as Member[]).map((m) => ({ ...m, rules: normalizeRules(m.rules) })); }
  catch { cache = []; }
  return cache;
}

function write(next: Member[], remote = false) {
  cache = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
  if (!remote) pushState({ members: next });
}

export function useMembers(): Member[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, read, () => EMPTY);
}

export const members = {
  add(name: string, template: TemplateId) {
    const m: Member = { id: crypto.randomUUID(), name: name.trim().slice(0, 30), template, rules: rulesFor(template) };
    write([...read(), m]);
    return m;
  },
  update(id: string, patch: Partial<Omit<Member, "id">>) {
    write(read().map((m) => (m.id === id ? { ...m, ...patch, ...(patch.template ? { rules: patch.rules ?? rulesFor(patch.template) } : {}) } : m)));
  },
  remove(id: string) { write(read().filter((m) => m.id !== id)); },
  replace(next: Member[]) { write(next, true); },
  clear() { cache = []; localStorage.removeItem(KEY); listeners.forEach((l) => l()); },
};

if (typeof window !== "undefined") {
  window.addEventListener("ll:wipe", () => members.clear());
  window.addEventListener("ll:remote-state", (e) => {
    const list = (e as CustomEvent<{ members?: unknown }>).detail?.members;
    // An empty list on the server never erases this device's members (first sign-in keeps them).
    if (Array.isArray(list) && (list.length || !read().length)) members.replace(list as Member[]);
    // No list on the server yet: send what this device has.
    else if (read().length) pushState({ members: read() });
  });
}
