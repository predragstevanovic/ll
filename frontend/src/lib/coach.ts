"use client";

import * as l1 from "./l1-cache";
import { normalizeRules, withVersion } from "./rules";
import { supabase } from "./supabase";
import { pushRules } from "./sync";
import type { RuleProfile } from "./types";

const sb = () => supabase();
const me = async () => (await sb().auth.getSession()).data.session?.user.id ?? null;

// ── coach side ──
export interface ClientRow { id: string; name: string; email: string; since: string; scans: number; pass: number; fail: number; last: string | null }
export interface ClientItem { hash: string; name: string | null; brand: string | null; status: string | null; barcode: string | null; at: string; nutrition: Record<string, number | null> | null; rules: string[] | null }
export interface ClientDetail { rules: RuleProfile | null; members: { name: string; template: string }[] | null; items: ClientItem[] }
export interface Note { id: string; coach_id: string; client_id: string; hash: string | null; product: string | null; body: string; created_at: string }
export interface Assignment { id: string; coach_id: string; client_id: string; rules: RuleProfile; message: string | null; applied_at: string | null; created_at: string }

export async function coachInvite(): Promise<string> {
  const { data, error } = await sb().from("coach_invites").insert({}).select("token").single();
  if (error) throw error;
  return `${location.origin}/?coach=${data.token}`;
}
export async function clients(): Promise<ClientRow[]> {
  const { data, error } = await sb().rpc("coach_clients_overview");
  if (error) throw error;
  return (data ?? []) as ClientRow[];
}
export async function clientDetail(id: string): Promise<ClientDetail> {
  const { data, error } = await sb().rpc("coach_client_detail", { p_client: id });
  if (error) throw error;
  return data as ClientDetail;
}
export async function notesFor(client: string): Promise<Note[]> {
  const { data } = await sb().from("coach_notes").select("*").eq("client_id", client).order("created_at", { ascending: false }).limit(100);
  return (data ?? []) as Note[];
}
export async function addNote(client: string, body: string, item?: { hash: string; name: string | null }) {
  const { error } = await sb().from("coach_notes").insert({ client_id: client, body, hash: item?.hash ?? null, product: item?.name ?? null });
  if (error) throw error;
}
export async function assignRules(client: string, rules: RuleProfile, message: string) {
  const { error } = await sb().from("coach_assignments").insert({ client_id: client, rules, message: message || null });
  if (error) throw error;
}
export async function endLink(coach: string, client: string) {
  const { error } = await sb().from("coach_clients").delete().eq("coach_id", coach).eq("client_id", client);
  if (error) throw error;
}

// ── client side ──
export async function coachInviteInfo(token: string): Promise<{ coach: string; expired: boolean } | null> {
  const { data } = await sb().rpc("coach_invite_info", { p_token: token });
  return (data as { coach: string; expired: boolean } | null) ?? null;
}
export async function acceptCoach(token: string) {
  const { error } = await sb().rpc("accept_coach", { p_token: token });
  if (error) throw error;
}
export interface MyCoach { coach_id: string; name: string; consent_at: string }
export async function myCoaches(): Promise<MyCoach[]> {
  const uid = await me();
  if (!uid) return [];
  const { data } = await sb().from("coach_clients").select("coach_id,consent_at").eq("client_id", uid);
  const rows = (data ?? []) as { coach_id: string; consent_at: string }[];
  if (!rows.length) return [];
  const { data: users } = await sb().rpc("coach_names", { p_ids: rows.map((r) => r.coach_id) });
  const names = new Map(((users ?? []) as { id: string; name: string }[]).map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, name: names.get(r.coach_id) ?? "—" }));
}
export async function myNotes(): Promise<Note[]> {
  const uid = await me();
  if (!uid) return [];
  const { data } = await sb().from("coach_notes").select("*").eq("client_id", uid).order("created_at", { ascending: false }).limit(30);
  return (data ?? []) as Note[];
}
export async function myAssignments(): Promise<Assignment[]> {
  const uid = await me();
  if (!uid) return [];
  const { data } = await sb().from("coach_assignments").select("*").eq("client_id", uid).order("created_at", { ascending: false }).limit(10);
  return (data ?? []) as Assignment[];
}
/** The client accepts the coach's rules: they become the device rules and sync like any rule change. */
export async function applyAssignment(a: Assignment) {
  const rules = withVersion(normalizeRules(a.rules));
  await l1.saveProfile(rules);
  pushRules(rules);
  window.dispatchEvent(new CustomEvent("ll:remote-rules", { detail: rules }));
  await sb().from("coach_assignments").update({ applied_at: new Date().toISOString() }).eq("id", a.id);
}
