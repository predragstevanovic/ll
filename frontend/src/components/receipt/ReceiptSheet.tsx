"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { AlertTriangle, Check, ChevronRight, FilePlus2, Loader2, QrCode, ReceiptText, RotateCcw } from "lucide-react";
import { Sheet } from "@/components/scanner/Sheet";
import { allSpaces, MAIN, useCollections } from "@/lib/collections";
import { localeOf, useT, type Key } from "@/lib/i18n";
import type { OffProduct } from "@/lib/off";
import { basketOf, isReceiptUrl, loadProducts, readReceipt, ReceiptError, saveReceipt, toLatin, type ReceiptData } from "@/lib/receipt";
import { programRow } from "@/lib/sync";
import { ruleText } from "@/lib/ruleText";
import type { RuleProfile, Status } from "@/lib/types";

const PILL: Record<Status, string> = {
  PASS: "bg-pass/12 text-pass border-pass/30",
  WARN: "bg-warn/12 text-warn border-warn/30",
  FAIL: "bg-fail/12 text-fail border-fail/30",
};
const BAR: Record<string, string> = { PASS: "bg-pass", WARN: "bg-warn", FAIL: "bg-fail", other: "bg-ink-faint/40", unknown: "bg-line-strong" };

/**
 * A whole fiscal receipt at once: every line gets a verdict by the user's
 * rules, the basket gets a score, and the spend is split by verdict.
 */
export function ReceiptSheet({ open, url, rules, onClose, onScanQr, onOpenProduct, onImport }: {
  open: boolean;
  url: string | null;
  rules: RuleProfile;
  onClose: () => void;
  onScanQr: () => void;
  onOpenProduct: (p: OffProduct) => void;
  onImport: (products: OffProduct[]) => Promise<void>;
}) {
  const { t, lang } = useT();
  const { spaces, active } = useCollections();
  const [link, setLink] = useState("");
  const [data, setData] = useState<ReceiptData | null>(null);
  const [products, setProducts] = useState<Map<string, OffProduct>>(new Map());
  const [phase, setPhase] = useState<"input" | "reading" | "matching" | "done">("input");
  const [progress, setProgress] = useState({ d: 0, n: 0 });
  const [err, setErr] = useState("");
  const [imported, setImported] = useState("");

  const read = async (u: string) => {
    setErr(""); setImported(""); setData(null); setPhase("reading");
    try {
      const d = await readReceipt(u);
      setData(d);
      setPhase("matching");
      const ps = await loadProducts(d, (done, total) => setProgress({ d: done, n: total }));
      setProducts(ps);
      setPhase("done");
    } catch (e) {
      const code = e instanceof ReceiptError ? e.code : "NETWORK";
      setErr(t((`rc.err.${code}` as Key)) || code);
      setPhase("input");
    }
  };

  useEffect(() => {
    if (!open || !url) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a scanned QR starts reading right away
    setLink(url);
    void read(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per scanned link
  }, [open, url]);

  const basket = useMemo(() => (data ? basketOf(data, products, rules) : null), [data, products, rules]);
  const money = (n: number) => new Intl.NumberFormat(localeOf(lang), { style: "currency", currency: "RSD", maximumFractionDigits: 0 }).format(n);
  const space = allSpaces(spaces, t).find((s) => s.id === (active ?? MAIN)) ?? { id: MAIN, name: t("rs.mainSpace") };
  const importable = basket?.lines.filter((l) => l.product).map((l) => l.product!) ?? [];

  const doImport = async () => {
    if (!data || !basket) return;
    await onImport([...new Map(importable.map((p) => [p.code, p])).values()]);
    await saveReceipt(data, basket, programRow(space.id)?.id ?? null).catch(() => {});
    setImported(t("rc.imported", { p: space.name }));
  };
  const reset = () => { setData(null); setLink(""); setPhase("input"); setErr(""); setImported(""); };

  return (
    <Sheet open={open} onClose={onClose} title={t("rc.title")} eyebrow={<><ReceiptText className="size-3.5" /> {t("rc.open").toUpperCase()}</>} wide>
      {phase === "input" && (
        <div>
          <p className="text-[14px] leading-relaxed text-ink-dim">{t("rc.intro")}</p>
          <button onClick={onScanQr} className="btn-signal mt-5 !h-12 w-full !rounded-2xl"><QrCode className="size-5" /> {t("rc.scanQr")}</button>
          <form onSubmit={(e) => { e.preventDefault(); if (link.trim()) void read(link.trim()); }} className="mt-3 flex items-center gap-1.5 rounded-2xl border border-line bg-canvas p-1.5 pl-4">
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={t("rc.paste")} inputMode="url" className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-faint focus:outline-none" />
            <button type="submit" disabled={!isReceiptUrl(link)} className="h-10 rounded-xl bg-ink px-4 text-[14px] text-canvas disabled:opacity-30">{t("rc.read")}</button>
          </form>
          {err && <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] text-fail"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {err}</p>}
        </div>
      )}

      {(phase === "reading" || phase === "matching") && (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="size-7 animate-spin text-signal-ink" />
          <p className="font-mono text-[12px] tracking-[0.08em] text-ink-dim">
            {phase === "reading" ? t("rc.reading") : t("rc.matching", { d: progress.d, n: progress.n })}
          </p>
          {data && <p className="text-[13px] text-ink-faint">{toLatin(data.store)}</p>}
        </div>
      )}

      {phase === "done" && data && basket && (
        <div>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="truncate font-display text-xl font-bold tracking-[-0.02em] text-ink">{toLatin(data.store)}</div>
              <div className="truncate text-[12px] text-ink-faint">{toLatin(data.address)}</div>
              {data.issuedAt && <div className="mt-0.5 font-mono text-[11px] text-ink-faint num">{new Date(data.issuedAt).toLocaleString(localeOf(lang), { dateStyle: "medium", timeStyle: "short" })}</div>}
            </div>
            <div className="shrink-0 text-right">
              <div className="font-mono text-[10px] tracking-[0.12em] text-ink-faint">{t("rc.total").toUpperCase()}</div>
              <div className="font-display text-2xl font-bold text-ink num">{money(data.total)}</div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
            <ScoreRing score={basket.score} label={t("rc.score")} empty={!basket.matched} />
            <div>
              <div className="flex h-3 overflow-hidden rounded-full bg-line">
                {(["PASS", "WARN", "FAIL", "unknown", "other"] as const).map((k) => basket.spend[k] > 0 && (
                  <motion.span key={k} className={BAR[k]} initial={{ width: 0 }} animate={{ width: `${(basket.spend[k] / Math.max(data.total, 1)) * 100}%` }} transition={{ duration: 0.7 }} />
                ))}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
                {([["PASS", "rc.spendFit"], ["WARN", "rc.spendWarn"], ["FAIL", "rc.spendFail"], ["unknown", "rc.spendUnknown"], ["other", "rc.spendOther"]] as const).map(([k, label]) => basket.spend[k] > 0 && (
                  <li key={k} className="flex items-center gap-2 text-ink-dim">
                    <span className={clsx("size-2.5 rounded-full", BAR[k])} /> {t(label)} <span className="ml-auto font-mono text-ink num">{money(basket.spend[k])}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="mt-3 text-[12px] text-ink-faint">{t("rc.matched", { m: basket.matched, n: basket.food })}{!data.ai && ` · ${t("rc.aiOff")}`}</p>

          {basket.worst && (
            <button onClick={() => basket.worst?.product && onOpenProduct(basket.worst.product)} className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-fail/40 bg-fail/5 p-3 text-left">
              <AlertTriangle className="size-5 shrink-0 text-fail" />
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] text-fail">{t("rc.worst")}</span>
                <span className="block truncate text-[14px] font-medium text-ink">{basket.worst.view?.productName ?? basket.worst.name}</span>
                <span className="block truncate text-[12px] text-ink-dim">{basket.worst.view?.triggeredRules.filter((r) => r.severity === "FAIL").map((r) => ruleText(r, t)).slice(0, 2).join(" · ")}</span>
              </span>
              <span className="font-mono text-[13px] text-ink num">{money(basket.worst.total)}</span>
            </button>
          )}

          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
            {basket.lines.map((l, i) => (
              <li key={i}>
                <button disabled={!l.product} onClick={() => l.product && onOpenProduct(l.product)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left enabled:hover:bg-panel-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-ink">{toLatin(l.name)}</span>
                    <span className="block truncate text-[11px] text-ink-faint">
                      {l.qty !== 1 && <>{l.qty} × {money(l.unitPrice)} · </>}
                      {l.product ? (l.view?.productName ?? l.match?.name) : l.food ? t("rc.unknown") : t("rc.notFood")}
                    </span>
                  </span>
                  {l.status ? (
                    <span className={clsx("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", PILL[l.status])}>{t(`rep.s.${l.status}` as Key)}</span>
                  ) : null}
                  <span className="w-20 shrink-0 text-right font-mono text-[13px] text-ink num">{money(l.total)}</span>
                  {l.product && <ChevronRight className="size-4 shrink-0 text-ink-faint" />}
                </button>
              </li>
            ))}
          </ul>

          {imported ? (
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-pass/10 px-4 py-3 text-[14px] text-pass"><Check className="size-4" /> {imported}</p>
          ) : importable.length > 0 && (
            <button onClick={doImport} className="btn-signal mt-4 !h-12 w-full !rounded-2xl"><FilePlus2 className="size-4" /> {t("rc.import", { n: new Set(importable.map((p) => p.code)).size, p: space.name })}</button>
          )}
          <button onClick={reset} className="mt-2 flex h-10 w-full items-center justify-center gap-2 text-[13px] text-ink-dim hover:text-ink"><RotateCcw className="size-4" /> {t("rc.again")}</button>
        </div>
      )}
    </Sheet>
  );
}

function ScoreRing({ score, label, empty }: { score: number; label: string; empty: boolean }) {
  const r = 34, c = 2 * Math.PI * r;
  const color = score >= 80 ? "var(--color-pass)" : score >= 55 ? "var(--color-warn)" : "var(--color-fail)";
  return (
    <div className="flex items-center gap-3">
      <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden>
        <circle cx="42" cy="42" r={r} fill="none" stroke="var(--color-line)" strokeWidth="8" />
        {!empty && (
          <motion.circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" transform="rotate(-90 42 42)"
            strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 0.9 }} />
        )}
        <text x="42" y="48" textAnchor="middle" className="fill-ink font-display text-[20px] font-bold">{empty ? "–" : score}</text>
      </svg>
      <span className="font-mono text-[11px] tracking-[0.1em] text-ink-faint sm:hidden">{label.toUpperCase()}</span>
      <span className="hidden font-mono text-[11px] tracking-[0.1em] text-ink-faint sm:block sm:w-16">{label.toUpperCase()}</span>
    </div>
  );
}
