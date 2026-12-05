"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, ListChecks, Loader2, Mic, OctagonX, Plus, ShoppingCart, Sparkles, Trash2, X } from "lucide-react";
import { Sheet } from "@/components/scanner/Sheet";
import { localeOf, useT, type Key } from "@/lib/i18n";
import { shopping, splitItems, suggest, useShoppingList, type Suggestion } from "@/lib/shopping";
import type { RuleProfile, Status } from "@/lib/types";

const DOT: Record<Status, string> = { PASS: "bg-pass", WARN: "bg-warn", FAIL: "bg-fail" };

interface Recognition { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void }

/** Button that opens the list; shows how many items are still open. */
export function ShoppingButton({ space, onOpen }: { space: string; onOpen: () => void }) {
  const { t } = useT();
  const open = useShoppingList(space).filter((x) => !x.done).length;
  return (
    <button onClick={onOpen} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 text-[13px] text-ink hover:border-line-strong">
      <ListChecks className="size-4 text-signal-ink" /> {t("sh.title")}{open > 0 && <span className="rounded-full bg-signal px-1.5 font-mono text-[11px] text-carbon num">{open}</span>}
    </button>
  );
}

export function ShoppingList({ open, space, spaceName, shared, rules, onClose, onScan, onTrip }: {
  open: boolean; space: string; spaceName: string; shared: boolean; rules: RuleProfile; onClose: () => void; onScan: () => void; onTrip?: () => void;
}) {
  const { t, lang } = useT();
  const items = useShoppingList(space);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [tips, setTips] = useState<Record<string, Suggestion[] | "loading">>({});
  const todo = items.filter((x) => !x.done);
  const done = items.filter((x) => x.done);
  const money = (n: number) => new Intl.NumberFormat(localeOf(lang), { style: "currency", currency: "RSD", maximumFractionDigits: 0 }).format(n);

  const add = (raw: string) => { shopping.add(space, splitItems(raw)); setText(""); };

  const Rec = typeof window !== "undefined"
    ? ((window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition)
    : undefined;
  const listen = () => {
    if (!Rec) return;
    const r = new Rec();
    r.lang = lang === "sr" ? "sr-RS" : localeOf(lang);
    r.interimResults = false;
    r.onresult = (e) => add(Array.from(e.results).map((x) => x[0].transcript).join(", "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    setListening(true);
    r.start();
  };

  const loadTips = async (id: string, q: string) => {
    if (tips[id]) { setTips(({ [id]: _, ...rest }) => rest); return; }
    setTips((s) => ({ ...s, [id]: "loading" }));
    const list = await suggest(q, rules).catch(() => []);
    setTips((s) => ({ ...s, [id]: list }));
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("sh.title")} eyebrow={<><ListChecks className="size-3.5" /> {spaceName.toUpperCase()}{shared && ` · ${t("sy.shared").toUpperCase()}`}</>}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) add(text); }} className="flex items-center gap-1.5 rounded-2xl border border-line bg-canvas p-1.5 pl-4 focus-within:border-signal">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("sh.ph")} aria-label={t("sh.ph")} className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-faint focus:outline-none" />
        {Rec && (
          <button type="button" onClick={listen} aria-label={t("sh.voice")} title={t("sh.voice")} className={clsx("flex size-10 items-center justify-center rounded-xl", listening ? "animate-pulse bg-fail/15 text-fail" : "text-ink-dim hover:text-ink")}>
            <Mic className="size-5" />
          </button>
        )}
        <button type="submit" aria-label={t("sh.add")} disabled={!text.trim()} className="flex size-10 items-center justify-center rounded-xl bg-ink text-canvas disabled:opacity-30"><Plus className="size-5" /></button>
      </form>
      <p className="mt-2 text-[12px] text-ink-faint">{listening ? t("sh.listening") : shared ? t("sh.hintShared") : t("sh.hint")}</p>
      {shared && onTrip && (
        <button onClick={onTrip} className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-signal/40 bg-signal/10 px-4 py-3 text-left">
          <ShoppingCart className="size-5 shrink-0 text-signal-ink" />
          <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium text-ink">{t("tr.title")}</span><span className="block text-[12px] text-ink-dim">{t("tr.cta")}</span></span>
        </button>
      )}

      {!items.length && <p className="mt-6 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-[14px] text-ink-faint">{t("sh.empty")}</p>}

      <ul className="mt-4 flex flex-col gap-1.5">
        {todo.map((x) => {
          const tip = tips[x.id];
          return (
            <li key={x.id} className={clsx("rounded-2xl border bg-panel", x.status === "FAIL" ? "border-fail/50" : "border-line")}>
              <div className="flex items-center gap-2 px-2 py-1.5">
                <button onClick={() => shopping.toggle(space, x.id)} aria-label={t("sh.check")} className="flex size-9 shrink-0 items-center justify-center rounded-full">
                  <span className="size-5 rounded-md border-2 border-line-strong" />
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-ink">{x.text}</span>
                  {x.status === "FAIL" && <span className="flex items-center gap-1 text-[12px] text-fail"><OctagonX className="size-3.5" /> {t("sh.failed")}</span>}
                </span>
                <button onClick={() => loadTips(x.id, x.text)} aria-label={t("sh.suggest")} title={t("sh.suggest")} className={clsx("flex size-9 items-center justify-center rounded-full", tip ? "bg-signal/20 text-signal-ink" : "text-ink-faint hover:text-ink")}>
                  <Sparkles className="size-4" />
                </button>
                <button onClick={() => shopping.remove(space, x.id)} aria-label={t("sh.remove")} className="flex size-9 items-center justify-center rounded-full text-ink-faint hover:text-fail"><X className="size-4" /></button>
              </div>
              {tip && (
                <div className="border-t border-line px-4 py-2.5">
                  {tip === "loading" ? <Loader2 className="size-4 animate-spin text-ink-faint" /> : !tip.length ? <p className="text-[12px] text-ink-faint">{t("sh.noTips")}</p> : (
                    <ul className="flex flex-col gap-1.5">
                      {tip.map((s) => (
                        <li key={s.barcode} className="flex items-center gap-2 text-[13px]">
                          <span className={clsx("size-2 shrink-0 rounded-full", DOT[s.status])} aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-ink">{s.name}{s.brand && <span className="text-ink-faint"> · {s.brand}</span>}</span>
                          <span className="shrink-0 text-[11px] text-ink-dim">{t(`rep.s.${s.status}` as Key)}</span>
                          {s.price != null && <span className="shrink-0 font-mono text-[12px] text-ink num" title={s.store ?? undefined}>{money(s.price)}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {todo.length > 0 && <button onClick={() => { onClose(); onScan(); }} className="btn-signal mt-4 !h-12 w-full !rounded-2xl">{t("sh.inStore")}</button>}

      {done.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.12em] text-ink-faint">
            <span>{t("sh.done").toUpperCase()} · {done.length}</span>
            <button onClick={() => shopping.clearDone(space)} className="inline-flex items-center gap-1 normal-case tracking-normal text-[12px] text-ink-dim hover:text-ink"><Trash2 className="size-3.5" /> {t("sh.clearDone")}</button>
          </div>
          <ul className="mt-1.5 flex flex-col">
            {done.map((x) => (
              <li key={x.id} className="flex items-center gap-2 px-2 py-1">
                <button onClick={() => shopping.toggle(space, x.id)} aria-label={t("sh.uncheck")} className="flex size-9 shrink-0 items-center justify-center">
                  <span className="flex size-5 items-center justify-center rounded-md bg-pass text-white"><Check className="size-3.5" /></span>
                </button>
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink-faint line-through">{x.text}</span>
                {x.status && <span className={clsx("size-2 rounded-full", DOT[x.status])} title={t(`rep.s.${x.status}` as Key)} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
