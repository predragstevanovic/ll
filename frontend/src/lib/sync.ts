"use client";

import { useSyncExternalStore } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { MAIN, collectionsState, setCollectionsHook, spaceOf, type Collection, type ScanMeta, type Space, type State } from "./collections";
import * as l1 from "./l1-cache";
import { reportStore, setReportHook, type ReportDraft } from "./report";
import { supabase } from "./supabase";
import type { RuleProfile, ScanView } from "./types";

/**
 * Account sync. Signed out, everything stays on the device as before. Signed
 * in, every program, product, note, category, report draft and rule set is
 * mirrored to Supabase (RLS: only members of a program see it), and changes
 * made by family members arrive live over Supabase Realtime.
 *
 * The device stays the fast path: the UI reads and writes local state only;
 * this module watches those writes (hooks in collections, report and L1) and
 * pushes the touched products a moment later. Remote changes are applied with
 * the `remote` flag so they never echo back. Conflicts: last write wins.
 */

const KEY = "ll-sync";

export type SyncStatus = "off" | "syncing" | "synced" | "offline" | "error";

interface Persisted {
  /** Account whose data is on this device; another account first wipes it. */
  owner: string | null;
  mainId: string | null;
  /** Which server program each product is stored in. */
  loc: Record<string, string>;
  dirty: string[];
  dirtyReports: string[];
  dirtyState: boolean;
}

interface ProgramRow {
  id: string; name: string; color: string; personal: boolean; owner_id: string;
  report: ReportDraft | null; list: unknown[]; updated_at: string;
}
interface ItemRow { program_id: string; hash: string; scan: ScanView; rv: number; meta: ScanMeta; updated_at: string }
interface StateRow { categories: Collection[] | null; rules: RuleProfile | null; members: unknown; settings: Record<string, unknown> | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let p: Persisted = { owner: null, mainId: null, loc: {}, dirty: [], dirtyReports: [], dirtyState: false };
let user: string | null = null;
let channel: RealtimeChannel | null = null;
let timer = 0;
let flushing: Promise<void> | null = null;
/** Program inserts/renames in flight; products wait for them (a product can't land in a program the server doesn't know yet). */
let spaceOps: Promise<void> = Promise.resolve();
let status: SyncStatus = "off";
let lastPull = 0;
const programs = new Map<string, ProgramRow>();
const memberCount = new Map<string, number>();
const statusListeners = new Set<() => void>();

function load() {
  try { p = { ...p, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { /* corrupt */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* quota */ }
}
function setStatus(s: SyncStatus) {
  if (status === s) return;
  status = s;
  statusListeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((cb) => { statusListeners.add(cb); return () => statusListeners.delete(cb); }, () => status, () => "off");
}

/** Server id of a local program ("main" is the user's personal program). */
export const serverId = (space: string) => (space === MAIN ? p.mainId : space);
const localId = (row: ProgramRow) => (row.personal ? MAIN : row.id);
const sb = (): SupabaseClient => supabase();

/** Tell the app the product list changed underneath it. */
const notify = () => window.dispatchEvent(new Event("ll:recent"));

// ── local → server ──────────────────────────────────────────────────

function markDirty(hashes: string[]) {
  if (!user) return;
  const set = new Set(p.dirty);
  hashes.forEach((h) => set.add(h));
  p.dirty = [...set];
  save();
  schedule();
}

function schedule(ms = 700) {
  if (!user) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flush(), ms);
}

const cleanMeta = (m?: ScanMeta) => {
  const out: ScanMeta = {};
  if (m?.col) out.col = m.col;
  if (m?.fav) out.fav = true;
  if (m?.name) out.name = m.name;
  if (m?.note) out.note = m.note;
  return out;
};

async function flush(): Promise<void> {
  if (!user || !p.mainId) return;
  if (flushing) { await flushing; return flush(); }
  flushing = (async () => {
    setStatus("syncing");
    try {
      await spaceOps;
      if (p.dirty.length) await flushItems();
      if (p.dirtyReports.length) await flushReports();
      if (p.dirtyState) await flushState();
      setStatus("synced");
    } catch {
      setStatus(navigator.onLine ? "error" : "offline");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void flush(), 15_000);
    }
  })();
  try { await flushing; } finally { flushing = null; }
}

async function flushItems() {
  const hashes = [...p.dirty];
  const local = await l1.latestByHash();
  const { meta } = collectionsState.get();
  const upserts: Record<string, unknown>[] = [];
  const deletes: { program_id: string; hash: string }[] = [];
  for (const h of hashes) {
    const at = local.get(h);
    const old = p.loc[h];
    if (!at) {
      if (old) deletes.push({ program_id: old, hash: h });
      continue;
    }
    const target = serverId(spaceOf(meta[h])) ?? p.mainId!;
    const pidOk = target === p.mainId || programs.has(target);
    const program = pidOk ? target : p.mainId!;
    upserts.push({ program_id: program, hash: h, scan: { ...at.scan, thumbnail: small(at.scan.thumbnail) }, rv: at.rv, meta: cleanMeta(meta[h]) });
    // Moved: the old copy goes, unless it sits in a shared program (others still want it there).
    if (old && old !== program && !((memberCount.get(old) ?? 1) > 1)) deletes.push({ program_id: old, hash: h });
  }
  for (let i = 0; i < upserts.length; i += 50) {
    const { error } = await sb().from("program_items").upsert(upserts.slice(i, i + 50), { onConflict: "program_id,hash" });
    if (error) throw error;
  }
  for (const d of deletes) {
    const { error } = await sb().from("program_items").delete().eq("program_id", d.program_id).eq("hash", d.hash);
    if (error) throw error;
  }
  for (const u of upserts) p.loc[u.hash as string] = u.program_id as string;
  for (const d of deletes) if (p.loc[d.hash] === d.program_id) delete p.loc[d.hash];
  p.dirty = p.dirty.filter((h) => !hashes.includes(h));
  save();
}

/** Photos of labels are kept small on the server (the device keeps its own copy). */
const small = (thumb?: string) => (thumb && thumb.length > 120_000 ? undefined : thumb);

async function flushReports() {
  const spaces = [...p.dirtyReports];
  for (const space of spaces) {
    const id = serverId(space);
    if (!id || (space !== MAIN && !programs.has(id))) continue;
    const { error } = await sb().from("programs").update({ report: reportStore.get(space) }).eq("id", id);
    if (error) throw error;
  }
  p.dirtyReports = p.dirtyReports.filter((s) => !spaces.includes(s));
  save();
}

let rulesSnapshot: RuleProfile | null = null;
let extraState: Record<string, unknown> = {};

async function flushState() {
  const row: Record<string, unknown> = { user_id: user, categories: collectionsState.get().collections, ...extraState };
  if (rulesSnapshot) row.rules = rulesSnapshot;
  const { error } = await sb().from("user_state").upsert(row, { onConflict: "user_id" });
  if (error) throw error;
  p.dirtyState = false;
  save();
}

/** Rules changed on this device. */
export function pushRules(rules: RuleProfile) {
  rulesSnapshot = rules;
  if (!user) return;
  p.dirtyState = true;
  save();
  schedule(1500);
}

/** Other per-account settings (family profiles, goals…) that follow the user. */
export function pushState(patch: Record<string, unknown>) {
  extraState = { ...extraState, ...patch };
  if (!user) return;
  p.dirtyState = true;
  save();
  schedule(1500);
}

function pushSpaces(prev: Space[], next: Space[]) {
  spaceOps = spaceOps.then(() => doPushSpaces(prev, next));
}

async function doPushSpaces(prev: Space[], next: Space[]) {
  if (!user) return;
  const before = new Map(prev.map((s) => [s.id, s]));
  const after = new Map(next.map((s) => [s.id, s]));
  try {
    for (const s of next) {
      const old = before.get(s.id);
      if (!old) {
        programs.set(s.id, { id: s.id, name: s.name, color: s.color, personal: false, owner_id: user, report: null, list: [], updated_at: new Date().toISOString() });
        memberCount.set(s.id, 1);
        const { error } = await sb().from("programs").insert({ id: s.id, owner_id: user, name: s.name, color: s.color });
        if (error) { programs.delete(s.id); throw error; }
      } else if (old.name !== s.name || old.color !== s.color) {
        await sb().from("programs").update({ name: s.name, color: s.color }).eq("id", s.id);
      }
    }
    for (const s of prev) {
      if (after.has(s.id)) continue;
      const row = programs.get(s.id);
      if (row && row.owner_id === user) await sb().from("programs").delete().eq("id", s.id);
      else if (row) await sb().from("program_members").delete().eq("program_id", s.id).eq("user_id", user);
      programs.delete(s.id);
    }
  } catch {
    setStatus("error");
  }
}

// ── server → local ──────────────────────────────────────────────────

async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await sb().from(table).select(columns).range(from, from + 499);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 500) return out;
  }
}

/** Pulls everything the user can see and makes the device match it. */
export async function pull(migrate = false) {
  if (!user) return;
  setStatus("syncing");
  const { data: mainId, error } = await sb().rpc("ensure_personal_program", { p_name: "Main" });
  if (error) throw error;
  p.mainId = mainId as string;

  const [rows, members, items, stateRows] = await Promise.all([
    fetchAll<ProgramRow>("programs", "id,name,color,personal,owner_id,report,list,updated_at"),
    fetchAll<{ program_id: string }>("program_members", "program_id"),
    fetchAll<ItemRow>("program_items", "program_id,hash,scan,rv,meta,updated_at"),
    sb().from("user_state").select("categories,rules,members,settings").eq("user_id", user).maybeSingle(),
  ]);
  programs.clear();
  for (const r of rows) programs.set(r.id, r);
  memberCount.clear();
  for (const m of members) memberCount.set(m.program_id, (memberCount.get(m.program_id) ?? 0) + 1);

  const local = collectionsState.get();
  const dirty = new Set(p.dirty);

  // Programs: the server list, plus (first sign-in) programs made on this device before.
  const spaces: Space[] = rows.filter((r) => !r.personal).map((r) => toSpace(r));
  const remap = new Map<string, string>();
  if (migrate) {
    for (const s of local.spaces ?? []) {
      if (programs.has(s.id)) continue;
      const id = UUID.test(s.id) ? s.id : crypto.randomUUID();
      remap.set(s.id, id);
      const { error: e } = await sb().from("programs").insert({ id, owner_id: user, name: s.name, color: s.color });
      if (e) continue;
      const row: ProgramRow = { id, name: s.name, color: s.color, personal: false, owner_id: user, report: null, list: [], updated_at: new Date().toISOString() };
      programs.set(id, row);
      memberCount.set(id, 1);
      spaces.push(toSpace(row));
      const draft = reportStore.get(s.id);
      if (draft.items.length) { reportStore.drop(s.id); reportStore.replace(id, draft); p.dirtyReports.push(id); }
    }
  }

  // Products: server rows become local; local-only rows are pushed (first sign-in / unsynced) or dropped (deleted elsewhere).
  const byHash = new Map<string, ItemRow>();
  for (const it of items) {
    const prev = byHash.get(it.hash);
    if (!prev || it.updated_at > prev.updated_at) byHash.set(it.hash, it);
  }
  const meta: Record<string, ScanMeta> = {};
  const loc: Record<string, string> = {};
  const have = await l1.latestByHash();
  for (const [h, it] of byHash) {
    loc[h] = it.program_id;
    if (dirty.has(h)) { if (local.meta[h]) meta[h] = local.meta[h]; continue; }
    const row = programs.get(it.program_id);
    meta[h] = { ...cleanMeta(it.meta), ...(row && !row.personal ? { space: row.id } : {}) };
    const mine = have.get(h);
    if (!mine || mine.scan.savedAt !== it.scan.savedAt || mine.rv !== it.rv) await l1.putScan(it.scan, it.rv, true).catch(() => {});
  }
  const gone: string[] = [];
  for (const h of have.keys()) {
    if (byHash.has(h)) continue;
    if (migrate || dirty.has(h)) {
      const m = local.meta[h];
      meta[h] = m?.space && remap.has(m.space) ? { ...m, space: remap.get(m.space) } : m ?? {};
      dirty.add(h);
    } else gone.push(h);
  }
  if (gone.length) await l1.deleteScans(gone, true).catch(() => {});
  p.loc = loc;
  p.dirty = [...dirty];

  // Categories and rules follow the account.
  if (migrate) rulesSnapshot ??= (await l1.loadProfile().catch(() => undefined)) ?? null;
  const st = stateRows.data as StateRow | null;
  let categories = local.collections;
  if (st?.categories && !p.dirtyState && !migrate) categories = st.categories;
  else if (migrate || !st?.categories) p.dirtyState = true;
  if (st?.rules && !migrate) window.dispatchEvent(new CustomEvent("ll:remote-rules", { detail: st.rules }));
  if (st) window.dispatchEvent(new CustomEvent("ll:remote-state", { detail: st }));

  const next: State = { collections: categories, meta, spaces, active: local.active && (local.active === MAIN || spaces.some((s) => s.id === local.active)) ? (remap.get(local.active) ?? local.active) : MAIN };
  collectionsState.replace(next);

  // Report drafts: the server copy, unless this device has unsent edits.
  for (const r of rows) {
    const space = localId(r);
    if (p.dirtyReports.includes(space)) continue;
    if (migrate && !r.report && reportStore.get(space).items.length) { p.dirtyReports.push(space); continue; }
    reportStore.replace(space, r.report);
  }
  for (const r of rows) window.dispatchEvent(new CustomEvent("ll:remote-list", { detail: { space: localId(r), list: r.list ?? [] } }));
  lastPull = Date.now();
  save();
  notify();
  window.dispatchEvent(new Event("ll:programs"));
  await flush();
}

const toSpace = (r: ProgramRow): Space => ({
  id: r.id, name: r.name, color: r.color,
  owner: r.owner_id === user,
  members: memberCount.get(r.id) ?? 1,
  shared: (memberCount.get(r.id) ?? 1) > 1,
});

/** Shopping list etc. stored on the program row, for other modules. */
export const programRow = (space: string) => programs.get(serverId(space) ?? "");

async function applyItem(row: ItemRow) {
  if (p.dirty.includes(row.hash)) return;
  await l1.putScan(row.scan, row.rv, true).catch(() => {});
  const s = collectionsState.get();
  const prog = programs.get(row.program_id);
  if (!prog) return;
  p.loc[row.hash] = row.program_id;
  save();
  collectionsState.replace({ ...s, meta: { ...s.meta, [row.hash]: { ...cleanMeta(row.meta), ...(prog.personal ? {} : { space: prog.id }) } } });
  notify();
}

async function removeItem(programId: string, hash: string) {
  if (p.dirty.includes(hash) || p.loc[hash] !== programId) return;
  delete p.loc[hash];
  save();
  await l1.deleteScans([hash], true).catch(() => {});
  const s = collectionsState.get();
  const meta = { ...s.meta };
  delete meta[hash];
  collectionsState.replace({ ...s, meta });
  notify();
}

function applyProgram(row: ProgramRow) {
  programs.set(row.id, row);
  const s = collectionsState.get();
  if (!row.personal) {
    const spaces = (s.spaces ?? []).map((x) => (x.id === row.id ? toSpace(row) : x));
    if (!spaces.some((x) => x.id === row.id)) spaces.push(toSpace(row));
    collectionsState.replace({ ...s, spaces });
  }
  const space = localId(row);
  if (!p.dirtyReports.includes(space)) reportStore.replace(space, row.report);
  window.dispatchEvent(new CustomEvent("ll:remote-list", { detail: { space, list: row.list ?? [] } }));
  window.dispatchEvent(new Event("ll:programs"));
}

function dropProgram(id: string) {
  if (!programs.has(id)) return;
  programs.delete(id);
  const s = collectionsState.get();
  const meta = Object.fromEntries(Object.entries(s.meta).filter(([, m]) => m.space !== id));
  const hashes = Object.keys(s.meta).filter((h) => s.meta[h].space === id);
  collectionsState.replace({ ...s, meta, spaces: (s.spaces ?? []).filter((x) => x.id !== id), active: s.active === id ? MAIN : s.active });
  reportStore.drop(id);
  void l1.deleteScans(hashes, true).then(notify);
  hashes.forEach((h) => delete p.loc[h]);
  save();
}

function subscribe() {
  channel?.unsubscribe();
  channel = sb().channel(`ll-sync-${user}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "program_items" }, (e) => {
      if (e.eventType === "DELETE") {
        const old = e.old as Partial<ItemRow>;
        if (old.program_id && old.hash) void removeItem(old.program_id, old.hash);
      } else void applyItem(e.new as ItemRow);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "programs" }, (e) => {
      if (e.eventType === "DELETE") dropProgram((e.old as { id: string }).id);
      else applyProgram(e.new as ProgramRow);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "program_members" }, () => {
      // Someone joined or left: refresh names, counts and (if it was us) the program list.
      void pull().catch(() => setStatus("error"));
    })
    .subscribe();
}

// ── lifecycle ───────────────────────────────────────────────────────

/** Called by the auth layer when the signed-in user changes (null = signed out). */
export async function startSync(userId: string | null) {
  if (userId === user) return;
  stopSync();
  if (!userId) {
    if (p.owner) wipeLocal();
    return;
  }
  load();
  if (p.owner && p.owner !== userId) wipeLocal();
  const migrate = !p.owner;
  user = userId;
  p.owner = userId;
  save();
  setCollectionsHook({
    meta: (hashes) => markDirty(hashes),
    spaces: (prev, next) => pushSpaces(prev, next),
    categories: () => { p.dirtyState = true; save(); schedule(1500); },
  });
  setReportHook((space) => { if (!p.dirtyReports.includes(space)) p.dirtyReports.push(space); save(); schedule(1500); });
  l1.setL1Hook((hashes) => markDirty(hashes === "*" ? Object.keys(p.loc) : hashes));
  try {
    await pull(migrate);
    subscribe();
  } catch {
    setStatus(navigator.onLine ? "error" : "offline");
  }
  window.addEventListener("focus", onFocus);
  window.addEventListener("online", onFocus);
}

function onFocus() {
  if (!user) return;
  if (Date.now() - lastPull > 30_000) void pull().catch(() => setStatus(navigator.onLine ? "error" : "offline"));
  else void flush();
}

function stopSync() {
  channel?.unsubscribe();
  channel = null;
  user = null;
  setCollectionsHook(null);
  setReportHook(null);
  l1.setL1Hook(null);
  window.removeEventListener("focus", onFocus);
  window.removeEventListener("online", onFocus);
  window.clearTimeout(timer);
  programs.clear();
  setStatus("off");
}

/** Signing out (or another account on this device) removes the previous account's data. */
function wipeLocal() {
  const s = collectionsState.get();
  for (const sp of s.spaces ?? []) reportStore.drop(sp.id);
  reportStore.replace(MAIN, null);
  collectionsState.replace({ collections: s.collections, meta: {}, spaces: [], active: MAIN });
  void l1.clearScans(true).then(notify);
  // Household profiles belong to the account too (lib/members listens for this).
  localStorage.removeItem("ll-members");
  extraState = {};
  window.dispatchEvent(new CustomEvent("ll:wipe"));
  p = { owner: null, mainId: null, loc: {}, dirty: [], dirtyReports: [], dirtyState: false };
  save();
}

/** Shopping list of a program (lib/shopping debounces). Signed out: stays on the device. */
export async function pushList(space: string, list: unknown[]) {
  const id = serverId(space);
  if (!user || !id || !programs.has(id)) return;
  const { error } = await sb().from("programs").update({ list }).eq("id", id);
  if (error) throw error;
  const row = programs.get(id);
  if (row) row.list = list;
}

// ── sharing ─────────────────────────────────────────────────────────

export interface Person { user_id: string; name: string; email: string; role: "owner" | "member" }

export async function people(space: string): Promise<Person[]> {
  const { data } = await sb().rpc("program_people", { pid: space });
  return (data ?? []) as Person[];
}

/** A link that lets someone join the program (valid 7 days). */
export async function createInvite(space: string): Promise<string> {
  await flush();
  const { data, error } = await sb().from("program_invites").insert({ program_id: space, created_by: user }).select("token").single();
  if (error) throw error;
  return `${location.origin}/?join=${(data as { token: string }).token}`;
}

export interface InviteInfo { program_id: string; program_name: string; color: string; inviter: string; members: number; expired: boolean }

export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  const { data } = await sb().rpc("invite_info", { p_token: token });
  return ((data ?? []) as InviteInfo[])[0] ?? null;
}

export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await sb().rpc("accept_invite", { p_token: token });
  if (error) throw error;
  await pull();
  return data as string;
}

export async function removePerson(space: string, userId: string) {
  const { error } = await sb().from("program_members").delete().eq("program_id", space).eq("user_id", userId);
  if (error) throw error;
  await pull();
}

/** Leave someone else's program: its products disappear from this device only. */
export async function leaveProgram(space: string) {
  if (!user) return;
  const { error } = await sb().from("program_members").delete().eq("program_id", space).eq("user_id", user);
  if (error) throw error;
  dropProgram(space);
}

export const syncUser = () => user;
