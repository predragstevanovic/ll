"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { supabase } from "./supabase";
import type { Status } from "./types";

/**
 * Live shopping trip in a shared program: who is in the store right now (Realtime
 * presence), and every product anyone scans shows up for the others at once
 * (broadcast). The products themselves sync as usual through program_items.
 */
export interface Shopper { id: string; name: string; shopping: boolean }
export interface TripScan { hash: string; by: string; byId: string; name: string; status: Status; at: number }
interface TripState {
  /** Local program id of the running trip. */
  space: string | null;
  startedAt: number;
  /** Who scanned which product (by clientHash). */
  by: Record<string, string>;
  shoppers: Shopper[];
}

const KEY = "ll-trip";
const listeners = new Set<() => void>();
let state: TripState = { space: null, startedAt: 0, by: {}, shoppers: [] };
let channel: RealtimeChannel | null = null;
let conn: { pid: string; space: string; me: { id: string; name: string } } | null = null;

if (typeof window !== "undefined") {
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY) ?? "{}"), shoppers: [] }; } catch { /* fresh */ }
}

function set(patch: Partial<TripState>) {
  state = { ...state, ...patch };
  const { space, startedAt, by } = state;
  localStorage.setItem(KEY, JSON.stringify({ space, startedAt, by }));
  listeners.forEach((l) => l());
}

export const useTrip = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => state);

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

function track() {
  if (!channel || !conn) return;
  void channel.track({ name: conn.me.name, shopping: state.space === conn.space });
}

/** Joins the program's trip channel (called while a shared program is open). */
export function connectTrip(pid: string, space: string, me: { id: string; name: string }) {
  if (conn?.pid === pid && conn.me.id === me.id) return;
  disconnectTrip();
  conn = { pid, space, me };
  channel = supabase().channel(`trip:${pid}`, { config: { presence: { key: me.id }, broadcast: { self: false } } })
    .on("presence", { event: "sync" }, () => {
      const raw = channel!.presenceState<{ name: string; shopping: boolean }>();
      const shoppers = Object.entries(raw).map(([id, metas]) => ({ id, name: metas[0]?.name ?? "?", shopping: metas.some((m) => m.shopping) }));
      set({ shoppers });
    })
    .on("broadcast", { event: "start" }, ({ payload }) => {
      const p = payload as { by: string; startedAt: number };
      if (state.space !== space) emit("ll:trip-invite", { ...p, space });
    })
    .on("broadcast", { event: "scan" }, ({ payload }) => {
      const p = payload as TripScan;
      set({ by: { ...state.by, [p.hash]: p.by } });
      if (state.space === space) emit("ll:trip-scan", p);
    })
    .subscribe((s) => { if (s === "SUBSCRIBED") track(); });
}

export function disconnectTrip() {
  if (channel) void supabase().removeChannel(channel);
  channel = null;
  conn = null;
  if (state.shoppers.length) set({ shoppers: [] });
}

export const trip = {
  start(space: string) {
    const startedAt = Date.now();
    set({ space, startedAt, by: {} });
    track();
    if (conn?.space === space) void channel?.send({ type: "broadcast", event: "start", payload: { by: conn.me.name, startedAt } });
  },
  join(space: string, startedAt: number) {
    set({ space, startedAt, by: {} });
    track();
  },
  end() {
    set({ space: null, startedAt: 0, by: {} });
    track();
  },
  /** My scan during a trip: the others see it at once. */
  announce(scan: { hash: string; name: string; status: Status }, space: string) {
    if (state.space !== space || !conn || conn.space !== space) return;
    const p: TripScan = { ...scan, by: conn.me.name, byId: conn.me.id, at: Date.now() };
    set({ by: { ...state.by, [scan.hash]: conn.me.name } });
    void channel?.send({ type: "broadcast", event: "scan", payload: p });
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("ll:wipe", () => { disconnectTrip(); set({ space: null, startedAt: 0, by: {} }); });
}
