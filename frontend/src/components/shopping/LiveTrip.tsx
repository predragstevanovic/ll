"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { Check, CircleAlert, OctagonX, ShoppingCart, Users, X } from "lucide-react";
import { Sheet } from "@/components/scanner/Sheet";
import { spaceOf, useCollections } from "@/lib/collections";
import { localeOf, useT } from "@/lib/i18n";
import * as l1 from "@/lib/l1-cache";
import { useMembers } from "@/lib/members";
import { evaluateSubject } from "@/lib/subject";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import { trip, useTrip, type TripScan } from "@/lib/trip";
import type { ScanView, Status } from "@/lib/types";

const ICON = { PASS: Check, WARN: CircleAlert, FAIL: OctagonX } as const;
const TONE: Record<Status, string> = { PASS: "text-pass", WARN: "text-warn", FAIL: "text-fail" };

/** Who is in the store now, as small avatars. */
function Shoppers() {
  const { shoppers } = useTrip();
  const list = shoppers.filter((s) => s.shopping);
  if (!list.length) return null;
  return (
    <span className="flex items-center -space-x-1.5">
      {list.map((s) => (
        <span key={s.id} title={s.name} className="relative flex size-7 items-center justify-center rounded-full border-2 border-panel bg-signal font-display text-[12px] font-bold uppercase text-carbon">
          {s.name[0]}
          <span className="absolute -bottom-0.5 -right-0.5 size-2.5 animate-pulse rounded-full border-2 border-panel bg-pass" />
        </span>
      ))}
    </span>
  );
}

/** The trip: everything anyone put in the cart since it started, checked for every household member, with a price estimate. */
export function LiveTrip({ open, space, spaceName, onClose, onScan }: { open: boolean; space: string; spaceName: string; onClose: () => void; onScan: () => void }) {
  const { t, lang } = useT();
  const st = useTrip();
  const { meta } = useCollections();
  const people = useMembers();
  const [scans, setScans] = useState<ScanView[]>([]);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const running = st.space === space;

  useEffect(() => {
    if (!open || !running) return;
    const load = () => void l1.recentScans(300).then(setScans).catch(() => setScans([]));
    load();
    window.addEventListener("ll:recent", load);
    return () => window.removeEventListener("ll:recent", load);
  }, [open, running]);

  const cart = useMemo(() => {
    const seen = new Set<string>();
    return scans.filter((s) => {
      if (seen.has(s.clientHash) || s.savedAt < st.startedAt - 60_000 || spaceOf(meta[s.clientHash]) !== space) return false;
      seen.add(s.clientHash);
      return true;
    });
  }, [scans, st.startedAt, meta, space]);

  const barcodes = useMemo(() => cart.map((s) => (s.subject?.kind === "off" ? s.subject.product.code : s.product?.barcode)).filter(Boolean) as string[], [cart]);
  useEffect(() => {
    if (!supabaseConfigured || !barcodes.length) return;
    void supabase().from("latest_prices").select("barcode,unit_price").in("barcode", barcodes).then(({ data }) => {
      const m: Record<string, number> = {};
      for (const r of (data ?? []) as { barcode: string; unit_price: number }[]) m[r.barcode] = Math.min(m[r.barcode] ?? Infinity, r.unit_price);
      setPrices(m);
    });
  }, [barcodes]);

  const rows = cart.map((s) => {
    const code = s.subject?.kind === "off" ? s.subject.product.code : s.product?.barcode;
    const bad = s.subject ? people.filter((m) => evaluateSubject(s.subject!, m.rules).status === "FAIL").map((m) => m.name) : [];
    return { s, by: st.by[s.clientHash], price: code ? prices[code] : undefined, bad };
  });
  const total = rows.reduce((a, r) => a + (r.price ?? 0), 0);
  const priced = rows.filter((r) => r.price != null).length;
  const money = (n: number) => new Intl.NumberFormat(localeOf(lang), { style: "currency", currency: "RSD", maximumFractionDigits: 0 }).format(n);
  const counts = { PASS: 0, WARN: 0, FAIL: 0 } as Record<Status, number>;
  rows.forEach((r) => r.s.status && counts[r.s.status]++);

  return (
    <Sheet open={open} onClose={onClose} title={t("tr.title")} eyebrow={<><ShoppingCart className="size-3.5" /> {spaceName.toUpperCase()}</>}>
      {!running ? (
        <div className="rounded-2xl border border-dashed border-line px-5 py-8 text-center">
          <p className="text-[15px] text-ink">{t("tr.intro")}</p>
          <p className="mt-1 text-[13px] text-ink-dim">{t("tr.introHint")}</p>
          <button onClick={() => trip.start(space)} className="btn-signal mx-auto mt-5 h-11 px-5 text-[14px]"><ShoppingCart className="size-4" /> {t("tr.start")}</button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-panel-2 px-4 py-3">
            <span className="flex items-center gap-2 text-[13px] text-ink"><span className="size-2 animate-pulse rounded-full bg-fail" /> {t("tr.live")}</span>
            <Shoppers />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            <div className="rounded-xl border border-line px-2 py-2"><div className="font-display text-2xl font-bold text-ink num">{rows.length}</div><div className="text-[11px] text-ink-faint">{t("tr.items")}</div></div>
            {(["PASS", "WARN", "FAIL"] as const).map((k) => (
              <div key={k} className="rounded-xl border border-line px-2 py-2"><div className={clsx("font-display text-2xl font-bold num", TONE[k])}>{counts[k]}</div><div className="text-[11px] text-ink-faint">{t(`rep.s.${k}`)}</div></div>
            ))}
          </div>
          {!rows.length && <p className="mt-5 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-[14px] text-ink-faint">{t("tr.empty")}</p>}
          <ul className="mt-4 flex flex-col gap-1.5">
            <AnimatePresence initial={false}>
              {rows.map(({ s, by, price, bad }) => {
                const Icon = ICON[s.status ?? "WARN"];
                return (
                  <motion.li key={s.clientHash} layout initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
                    className={clsx("flex items-start gap-3 rounded-2xl border bg-panel px-3.5 py-2.5", s.status === "FAIL" ? "border-fail/50" : "border-line")}>
                    <Icon className={clsx("mt-0.5 size-5 shrink-0", TONE[s.status ?? "WARN"])} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] text-ink">{s.productName || t("v.unnamed")}</span>
                      <span className="block text-[12px] text-ink-faint">{[by && t("tr.by", { x: by }), new Date(s.savedAt).toLocaleTimeString(localeOf(lang), { timeStyle: "short" })].filter(Boolean).join(" · ")}</span>
                      {bad.length > 0 && <span className="mt-0.5 flex items-center gap-1 text-[12px] text-fail"><Users className="size-3.5" /> {t("tr.notFor", { x: bad.join(", ") })}</span>}
                    </span>
                    {price != null && <span className="shrink-0 font-mono text-[13px] text-ink num">{money(price)}</span>}
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {priced > 0 && (
            <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
              <span className="text-[13px] text-ink-dim">{t("tr.total", { n: priced, m: rows.length })}</span>
              <span className="font-display text-2xl font-bold text-ink num">≈ {money(total)}</span>
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button onClick={onScan} className="btn-signal h-11 flex-1 text-[14px]">{t("tr.scan")}</button>
            <button onClick={() => { trip.end(); onClose(); }} className="btn-ghost h-11 px-4 text-[14px]"><X className="size-4" /> {t("tr.end")}</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Small live notices: someone started a trip, or put something in the cart. */
export function TripToasts({ onOpen }: { onOpen: () => void }) {
  const { t } = useT();
  const [toast, setToast] = useState<{ id: number; text: string; status?: Status; invite?: { space: string; startedAt: number } } | null>(null);
  useEffect(() => {
    const onScan = (e: Event) => {
      const p = (e as CustomEvent<TripScan>).detail;
      setToast({ id: Date.now(), text: t("tr.toastScan", { x: p.by, y: p.name }), status: p.status });
    };
    const onInvite = (e: Event) => {
      const p = (e as CustomEvent<{ by: string; startedAt: number; space: string }>).detail;
      setToast({ id: Date.now(), text: t("tr.toastStart", { x: p.by }), invite: { space: p.space, startedAt: p.startedAt } });
    };
    window.addEventListener("ll:trip-scan", onScan);
    window.addEventListener("ll:trip-invite", onInvite);
    return () => { window.removeEventListener("ll:trip-scan", onScan); window.removeEventListener("ll:trip-invite", onInvite); };
  }, [t]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.invite ? 12000 : 5000);
    return () => clearTimeout(id);
  }, [toast]);
  const Icon = toast?.status ? ICON[toast.status] : ShoppingCart;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-20 z-[60] flex justify-center px-4">
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 shadow-2xl">
            <Icon className={clsx("size-5 shrink-0", toast.status ? TONE[toast.status] : "text-signal-ink")} />
            <span className="text-[14px] text-ink">{toast.text}</span>
            {toast.invite ? (
              <button onClick={() => { trip.join(toast.invite!.space, toast.invite!.startedAt); setToast(null); onOpen(); }} className="shrink-0 rounded-full bg-signal px-3 py-1.5 text-[13px] font-medium text-carbon">{t("tr.join")}</button>
            ) : (
              <button onClick={() => { setToast(null); onOpen(); }} className="shrink-0 text-[13px] text-ink-dim underline underline-offset-2">{t("tr.open")}</button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
