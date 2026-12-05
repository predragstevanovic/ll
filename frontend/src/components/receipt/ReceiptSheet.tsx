"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { AlertTriangle, Camera, Check, ChevronRight, ClipboardPaste, FilePlus2, ImageUp, Loader2, ReceiptText, RotateCcw } from "lucide-react";
import { CameraView } from "@/components/scanner/CameraView";
import { Sheet } from "@/components/scanner/Sheet";
import { codesFromImage } from "@/lib/barcode";
import { useDesktop } from "@/lib/device";
import { allSpaces, MAIN, useCollections } from "@/lib/collections";
import { localeOf, useT, type Key } from "@/lib/i18n";
import type { OffProduct } from "@/lib/off";
import { basketOf, extractReceiptUrl, isReceiptUrl, loadProducts, matchFromCatalog, readReceipt, ReceiptError, saveReceipt, toLatin, type ReceiptData } from "@/lib/receipt";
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
export function ReceiptSheet({ open, url, rules, onClose, onOpenProduct, onImport }: {
  open: boolean;
  url: string | null;
  rules: RuleProfile;
  onClose: () => void;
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
  const [busy, setBusy] = useState<"" | "decoding" | "importing">("");
  const [cam, setCam] = useState(true);
  const [drag, setDrag] = useState(false);
  const desktop = useDesktop();
  const fileRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);

  const read = async (u: string) => {
    setErr(""); setImported(""); setData(null); setPhase("reading");
    try {
      // Lines the server couldn't place get a second chance in the offline catalog.
      const d = await matchFromCatalog(await readReceipt(u));
      setData(d);
      setPhase("matching");
      const ps = await loadProducts(d, (done, total) => setProgress({ d: done, n: total }));
      setProducts(ps);
      setPhase("done");
    } catch (e) {
      const code = e instanceof ReceiptError ? e.code : "NETWORK";
      setErr(t((`rc.err.${code}` as Key)) || code);
      setCam(false); // don't re-read the same QR in a loop: the user taps "scan again"
      setPhase("input");
    }
  };

  /** A receipt link anywhere in the text: load it at once, no button needed. */
  const tryLink = (text: string) => {
    const u = extractReceiptUrl(text);
    if (!u) return false;
    setLink(u);
    void read(u);
    return true;
  };

  const fromClipboard = async (quiet = false) => {
    try { if (tryLink(await navigator.clipboard.readText())) return true; } catch { /* no permission */ }
    if (!quiet) setErr(t("rc.clipEmpty"));
    return false;
  };

  const fromImage = async (f: Blob) => {
    setErr(""); setBusy("decoding");
    const codes = await codesFromImage(f);
    setBusy("");
    if (codes.some(tryLink)) return;
    // The photo didn't give up its QR: a receipt link on the clipboard is the next best thing.
    if (await fromClipboard(true)) return;
    setErr(t("rc.noQr"));
    linkRef.current?.focus();
  };

  // Ctrl+V anywhere in the sheet: a screenshot of the receipt or its link.
  const onPasteRef = useRef<(e: ClipboardEvent) => void>(() => {});
  useEffect(() => {
    onPasteRef.current = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) { e.preventDefault(); void fromImage(file); return; }
      if (e.target === linkRef.current) return; // the field handles its own paste
      if (tryLink(e.clipboardData?.getData("text") ?? "")) e.preventDefault();
    };
  });
  useEffect(() => {
    if (!open || phase !== "input") return;
    const h = (e: ClipboardEvent) => onPasteRef.current(e);
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  }, [open, phase]);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a fresh sheet starts with the camera on
    setCam(true);
    if (!url) return;
    setLink(url);
    void read(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per scanned link
  }, [open, url]);

  const basket = useMemo(() => (data ? basketOf(data, products, rules) : null), [data, products, rules]);
  const money = (n: number) => new Intl.NumberFormat(localeOf(lang), { style: "currency", currency: "RSD", maximumFractionDigits: 0 }).format(n);
  const space = allSpaces(spaces, t).find((s) => s.id === (active ?? MAIN)) ?? { id: MAIN, name: t("rs.mainSpace") };
  const importable = basket?.lines.filter((l) => l.product).map((l) => l.product!) ?? [];

  const unique = new Set(importable.map((p) => p.code)).size;
  const unknown = basket ? basket.food - basket.matched : 0;

  const doImport = async () => {
    if (!data || !basket || busy) return;
    setBusy("importing");
    try {
      await onImport([...new Map(importable.map((p) => [p.code, p])).values()]);
      await saveReceipt(data, basket, programRow(space.id)?.id ?? null).catch(() => {});
      setImported(t("rc.imported", { p: space.name }));
    } finally {
      setBusy("");
    }
  };
  const reset = () => { setData(null); setLink(""); setPhase("input"); setErr(""); setImported(""); setCam(true); };

  return (
    <Sheet open={open} onClose={onClose} title={t("rc.title")} eyebrow={<><ReceiptText className="size-3.5" /> {t("rc.open").toUpperCase()}</>} wide>
      {phase === "input" && (
        <div>
          {desktop ? (
            <button type="button" onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void fromImage(f); }}
              className={clsx("flex h-72 w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-6 text-center transition",
                drag ? "border-signal bg-signal/10" : "border-line-strong bg-canvas hover:border-signal/70 hover:bg-panel-2")}>
              {busy === "decoding" ? <Loader2 className="size-10 animate-spin text-signal-ink" /> : <ImageUp className="size-10 text-signal-ink" />}
              <span className="font-display text-lg font-bold text-ink">{busy === "decoding" ? t("rc.decoding") : t("rc.drop")}</span>
              <span className="text-[13px] text-ink-faint">{t("rc.dropHint")}</span>
            </button>
          ) : cam ? (
            <div className="relative">
              <CameraView shape="qr" accept={isReceiptUrl} onCode={tryLink} hint={t("rc.camHint")} />
              {busy === "decoding" && (
                <div className="absolute inset-0 -mx-2 flex flex-col items-center justify-center gap-2 rounded-3xl bg-black/60 text-white sm:mx-0">
                  <Loader2 className="size-7 animate-spin" /> <span className="text-[13px]">{t("rc.decoding")}</span>
                </div>
              )}
            </div>
          ) : (
            <button onClick={() => { setErr(""); setCam(true); }} className="btn-signal !h-14 w-full !rounded-2xl text-[15px]"><Camera className="size-5" /> {t("rc.camAgain")}</button>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {!desktop && (
              <button onClick={() => fileRef.current?.click()} className="btn-ghost h-12 !rounded-2xl text-[14px]"><ImageUp className="size-4" /> {t("rc.photo")}</button>
            )}
            <button onClick={() => void fromClipboard()} className={clsx("btn-ghost h-12 !rounded-2xl text-[14px]", desktop && "col-span-2")}><ClipboardPaste className="size-4" /> {t("rc.pasteBtn")}</button>
          </div>

          <form onSubmit={(e) => { e.preventDefault(); if (!tryLink(link)) setErr(t("rc.err.NOT_A_RECEIPT")); }} className="mt-3 flex items-center gap-1.5 rounded-2xl border border-line bg-canvas p-1.5 pl-4">
            <input ref={linkRef} value={link} placeholder={t("rc.paste")} inputMode="url" autoComplete="off"
              onChange={(e) => { const v = e.target.value; const pasted = v.length - link.length > 20; setLink(v); if (pasted) tryLink(v); }}
              className="h-10 min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-faint focus:outline-none" />
            <button type="submit" disabled={!isReceiptUrl(link) && !extractReceiptUrl(link)} className="h-10 rounded-xl bg-ink px-4 text-[14px] text-canvas disabled:opacity-30">{t("rc.read")}</button>
          </form>
          <p className="mt-2 text-[12px] text-ink-faint">{t("rc.intro")}</p>
          {err && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-fail/8 px-3 py-2 text-[13px] text-fail"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {err}</p>}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromImage(f); }} />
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
                      {l.product ? `${l.match?.via === "catalog" ? "≈ " : ""}${l.view?.productName ?? l.match?.name}` : l.food ? t("rc.unknown") : t("rc.notFood")}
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

          <div className="sticky -bottom-6 -mx-6 mt-4 border-t border-line bg-panel/95 px-6 pb-6 pt-3 backdrop-blur">
            {imported ? (
              <p className="flex items-center gap-2 rounded-2xl bg-pass/10 px-4 py-3 text-[14px] text-pass"><Check className="size-4" /> {imported}</p>
            ) : (
              <button onClick={doImport} disabled={!unique || !!busy} className="btn-signal !h-13 w-full !rounded-2xl text-[15px] disabled:opacity-40">
                {busy === "importing" ? <Loader2 className="size-5 animate-spin" /> : <FilePlus2 className="size-5" />} {t("rc.import", { n: unique, p: space.name })}
              </button>
            )}
            {unknown > 0 && !imported && <p className="mt-2 text-center text-[12px] text-ink-faint">{t("rc.importNote", { u: unknown })}</p>}
            <button onClick={reset} className="mt-1 flex h-9 w-full items-center justify-center gap-2 text-[13px] text-ink-dim hover:text-ink"><RotateCcw className="size-4" /> {t("rc.again")}</button>
          </div>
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
