"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Database, Loader2, X } from "lucide-react";
import { pendingSubmissions, review, type Submission } from "@/lib/community";
import { localeOf, useT } from "@/lib/i18n";

const NUT: [string, string][] = [["energyKcal", "kcal"], ["fatG", "fat"], ["saturatedFatG", "sat"], ["sugarG", "sugar"], ["saltG", "salt"], ["proteinG", "prot"]];

/** Analysts approve labels users sent for barcodes the databases don't know. */
export function CommunityQueue() {
  const { t, lang } = useT();
  const [items, setItems] = useState<Submission[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => { void pendingSubmissions().then(setItems).catch(() => setItems([])); }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
  useEffect(load, [load]);

  const decide = async (s: Submission, ok: boolean) => {
    setBusy(s.id);
    await review(s.id, ok).catch(() => {});
    setBusy(null);
    setItems((l) => l?.filter((x) => x.id !== s.id) ?? null);
  };

  return (
    <section className="spot p-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><Database className="size-4" /> {t("cm.queue").toUpperCase()} · {items?.length ?? "…"}</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-dim">{t("cm.queueBody")}</p>
      {!items ? <div className="flex justify-center py-8"><Loader2 className="size-5 animate-spin text-ink-faint" /></div>
        : !items.length ? <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-faint">{t("cm.empty")}</p>
        : (
          <ul className="mt-4 divide-y divide-line">
            {items.map((s) => (
              <li key={s.id} className="py-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-ink">{s.name}</div>
                    <div className="font-mono text-[11px] text-ink-faint">{s.barcode} · {new Date(s.created_at).toLocaleDateString(localeOf(lang))} · {t("cm.confirmations", { n: s.confirmed_by.length })}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {NUT.map(([k, label]) => s.nutrition[k] != null && (
                        <span key={k} className="rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-dim">{label} {s.nutrition[k]}</span>
                      ))}
                    </div>
                    {s.ingredients && <p className="mt-1.5 line-clamp-2 text-[12px] text-ink-faint">{s.ingredients}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {busy === s.id ? <Loader2 className="size-5 animate-spin text-ink-faint" /> : (
                      <>
                        <button onClick={() => decide(s, false)} aria-label={t("cm.reject")} title={t("cm.reject")} className="flex size-9 items-center justify-center rounded-full border border-line text-fail hover:bg-fail/10"><X className="size-4" /></button>
                        <button onClick={() => decide(s, true)} aria-label={t("cm.approve")} title={t("cm.approve")} className="flex size-9 items-center justify-center rounded-full bg-signal text-carbon"><Check className="size-4" /></button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
