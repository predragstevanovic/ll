"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth";
import { currentLang } from "./i18n";
import { supabase, supabaseConfigured } from "./supabase";

export interface Alert { id: string; kind: "recall" | "reformulation"; title: string; body: string | null; barcode: string | null; read_at: string | null; created_at: string; recall_id: string | null }
export interface Recall { id: string; source: "manual" | "rasff"; title: string; product_name: string | null; brand: string | null; barcodes: string[]; reason: string | null; risk: string | null; country: string | null; url: string | null; published_at: string }

/** The signed-in user's alerts, live (Realtime on public.alerts, RLS: own rows only). */
export function useAlerts() {
  const { session } = useAuth();
  const user = session?.user.id;
  const [list, setList] = useState<Alert[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- signed out: no alerts
    if (!user || !supabaseConfigured) { setList([]); return; }
    const sb = supabase();
    const load = () => void sb.from("alerts").select("id,kind,title,body,barcode,read_at,created_at,recall_id").order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setList((data ?? []) as Alert[]));
    load();
    const ch = sb.channel(`ll-alerts-${user}`).on("postgres_changes", { event: "*", schema: "public", table: "alerts", filter: `user_id=eq.${user}` }, load).subscribe();
    return () => { void sb.removeChannel(ch); };
  }, [user]);
  return list;
}

export async function markRead(ids: string[]) {
  if (ids.length) await supabase().from("alerts").update({ read_at: new Date().toISOString() }).in("id", ids);
}

export async function recentRecalls(limit = 20): Promise<Recall[]> {
  const { data } = await supabase().from("recalls").select("*").order("published_at", { ascending: false }).limit(limit);
  return (data ?? []) as Recall[];
}

/** A recall that names this barcode (shown on the verdict). */
export async function recallFor(barcode: string): Promise<Recall | null> {
  if (!supabaseConfigured) return null;
  const { data } = await supabase().from("recalls").select("*").contains("barcodes", [barcode]).order("published_at", { ascending: false }).limit(1);
  return ((data ?? [])[0] as Recall) ?? null;
}

export async function addRecall(r: { title: string; product_name: string; brand: string; barcodes: string[]; reason: string; url: string }) {
  const { error } = await supabase().from("recalls").insert({
    title: r.title, product_name: r.product_name || null, brand: r.brand || null, barcodes: r.barcodes, reason: r.reason || null, url: r.url || null,
  });
  if (error) throw error;
  await fetch("/api/alerts/push", { method: "POST" }).catch(() => {});
}

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function key(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Asks for permission and stores this browser's push subscription with the account. */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported()) return false;
  if ((await Notification.requestPermission()) !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) }));
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { data: s } = await supabase().auth.getSession();
  const { error } = await supabase().from("push_subscriptions").upsert({ endpoint: j.endpoint, user_id: s.session?.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth, lang: currentLang() });
  return !error;
}

export async function pushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}
