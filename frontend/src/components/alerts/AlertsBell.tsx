"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Bell, BellRing, ExternalLink, FlaskConical, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { enablePush, markRead, recallFor, pushEnabled, pushSupported, recentRecalls, useAlerts, type Recall } from "@/lib/alerts";
import { localeOf, useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

/** Header bell: recalls of products you have, label changes, and the EU food alert feed. */
export function AlertsBell() {
  const { t, lang } = useT();
  const { session } = useAuth();
  const alerts = useAlerts();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"mine" | "eu">("mine");
  const [feed, setFeed] = useState<Recall[] | null>(null);
  const [push, setPush] = useState<boolean | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const unread = alerts.filter((a) => !a.read_at);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("alerts") === "1") {
      history.replaceState(null, "", location.pathname);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opened from a push notification
      setOpen(true);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    void pushEnabled().then(setPush);
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  useEffect(() => {
    if (open && tab === "eu" && !feed) void recentRecalls(25).then(setFeed);
  }, [open, tab, feed]);
  useEffect(() => {
    // Seen when the list is open for a moment.
    if (!open || !unread.length) return;
    const id = window.setTimeout(() => void markRead(unread.map((a) => a.id)), 2500);
    return () => clearTimeout(id);
  }, [open, unread]);

  if (!supabaseConfigured || !session) return null;
  const when = (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-label={t("al.title")} aria-expanded={open} className="relative flex size-9 items-center justify-center rounded-full border border-line bg-panel text-ink hover:border-line-strong">
        {unread.length ? <BellRing className="size-4 text-fail" /> : <Bell className="size-4" />}
        {unread.length > 0 && <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-fail px-1 font-mono text-[10px] text-white num">{unread.length}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label={t("al.title")} className="absolute right-0 top-11 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
          <div className="flex border-b border-line text-[13px]">
            {(["mine", "eu"] as const).map((k) => (
              <button key={k} onClick={() => setTab(k)} className={clsx("flex-1 py-2.5", tab === k ? "border-b-2 border-signal font-medium text-ink" : "text-ink-dim")}>{t(k === "mine" ? "al.mine" : "al.eu")}</button>
            ))}
          </div>
          <div className="max-h-[60dvh] overflow-y-auto">
            {tab === "mine" ? (
              !alerts.length ? <p className="px-4 py-8 text-center text-[13px] text-ink-faint">{t("al.empty")}</p> : (
                <ul className="divide-y divide-line">
                  {alerts.map((a) => (
                    <li key={a.id} className={clsx("flex gap-3 px-4 py-3", !a.read_at && "bg-fail/5")}>
                      {a.kind === "recall" ? <ShieldAlert className="mt-0.5 size-5 shrink-0 text-fail" /> : <FlaskConical className="mt-0.5 size-5 shrink-0 text-warn" />}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-ink-faint">{t(a.kind === "recall" ? "al.recall" : "al.reform")} · {when(a.created_at)}</div>
                        <div className="text-[14px] text-ink">{a.title}</div>
                        {a.body && <div className="text-[12px] text-ink-dim">{a.body}</div>}
                        {a.barcode && <a href={`/?barcode=${a.barcode}`} className="mt-1 inline-block text-[12px] text-signal-ink underline underline-offset-2">{t("al.open")}</a>}
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : !feed ? <p className="px-4 py-8 text-center text-[13px] text-ink-faint">…</p> : (
              <ul className="divide-y divide-line">
                <li className="px-4 py-2.5 text-[11px] leading-relaxed text-ink-faint">{t("al.euHint")}</li>
                {feed.map((r) => (
                  <li key={r.id} className="px-4 py-3">
                    <div className="text-[11px] text-ink-faint">{when(r.published_at)}{r.risk && ` · ${r.risk}`}{r.country && ` · ${r.country}`}</div>
                    <div className="text-[13px] text-ink">{r.title}</div>
                    {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-ink-dim underline underline-offset-2">{r.source === "rasff" ? "RASFF" : t("al.source")} <ExternalLink className="size-3" /></a>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pushSupported() && (
            <div className="border-t border-line px-4 py-3">
              {push ? <p className="text-[12px] text-pass">{t("al.pushOn")}</p> : (
                <button onClick={async () => setPush(await enablePush().catch(() => false))} className="text-[13px] text-ink underline underline-offset-2">{t("al.pushEnable")}</button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** On the verdict: this exact product (barcode) is in a recall. */
export function RecallBanner({ barcode }: { barcode?: string }) {
  const { t } = useT();
  const [r, setR] = useState<Recall | null>(null);
  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset for a new product
    setR(null);
    if (barcode) void recallFor(barcode).then((x) => alive && setR(x));
    return () => { alive = false; };
  }, [barcode]);
  if (!r) return null;
  return (
    <div role="alert" className="mt-5 flex items-start gap-3 rounded-2xl border-2 border-fail bg-fail/10 px-4 py-3.5">
      <ShieldAlert className="mt-0.5 size-6 shrink-0 text-fail" />
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-fail">{t("al.banner")}</div>
        <div className="text-[14px] text-ink">{r.title}</div>
        {r.reason && <div className="text-[13px] text-ink-dim">{r.reason}</div>}
        {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] text-ink-dim underline underline-offset-2">{t("al.source")} <ExternalLink className="size-3" /></a>}
      </div>
    </div>
  );
}
