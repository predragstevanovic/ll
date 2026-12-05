"use client";

import { allSpaces, collectionsState, localizeCols, MAIN } from "./collections";
import type { T } from "./i18n";
import * as l1 from "./l1-cache";
import type { Member } from "./members";
import { ruleText } from "./ruleText";
import { shopping } from "./shopping";
import type { RuleProfile, ScanView } from "./types";

/**
 * What the assistant may look at: the household's scanned products (synced
 * across devices and family programs), the rules, household profiles and the
 * open shopping list. Built on the device and sent with each question; the
 * backend never stores it.
 */
export async function assistantContext(rules: RuleProfile, members: Member[], t: T) {
  const state = collectionsState.get();
  const spaces = allSpaces(state.spaces ?? [], t);
  const spaceName = new Map(spaces.map((s) => [s.id, s.name]));
  const cols = new Map(localizeCols(state.collections, t).map((c) => [c.id, c.name]));
  const active = state.active && spaceName.has(state.active) ? state.active : MAIN;
  const scans = (await l1.recentScans().catch(() => [] as ScanView[])).filter((s) => s.state === "COMPLETE");

  const seen = new Set<string>();
  const items = scans.filter((s) => !seen.has(s.clientHash) && seen.add(s.clientHash)).slice(0, 400).map((s) => {
    const meta = state.meta[s.clientHash] ?? {};
    const off = s.subject?.kind === "off" ? s.subject.product : undefined;
    const n = s.nutrition ?? {};
    const nutrition: Record<string, number> = {};
    for (const [k, v] of Object.entries(n)) if (typeof v === "number") nutrition[k] = Math.round(v * 100) / 100;
    return {
      id: s.clientHash,
      name: meta.name || s.productName || "?",
      brand: s.product?.brand ?? off?.brands ?? null,
      barcode: s.product?.barcode ?? off?.code ?? null,
      program: spaceName.get(meta.space ?? MAIN) ?? spaceName.get(MAIN),
      category: meta.col ? cols.get(meta.col) ?? null : null,
      status: s.status,
      reasons: s.triggeredRules.filter((r) => r.severity !== "PASS").map((r) => ruleText(r, t)).slice(0, 6),
      nutrition,
      nutriscore: s.product?.nutriscore ?? null,
      nova: s.product?.nova ?? null,
      additives: s.additives.map((a) => a.code).slice(0, 12),
      allergens: s.product?.allergens ?? [],
      addedAt: new Date(s.savedAt).toISOString(),
      note: meta.note?.slice(0, 300) ?? null,
      price: null,
    };
  });

  return {
    items,
    programs: spaces.map((s) => s.name),
    activeProgram: spaceName.get(active),
    rules: rules as unknown as Record<string, unknown>,
    profiles: members.map((m) => ({ name: m.name, profile: m.template, maxSugarPer100g: m.rules.maxSugarPer100g, maxSaltPer100g: m.rules.maxSaltPer100g, allergens: m.rules.allergens, avoid: m.rules.avoid })),
    list: shopping.get(active).filter((x) => !x.done).map((x) => x.text),
  };
}
