"use client";

import { useEffect, useState } from "react";
import { BarChart3, Loader2 } from "lucide-react";
import { localeOf, useT, type Key } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

interface Week { week: string; scans: number; users: number; pass: number; warn: number; fail: number }
interface Overview {
  weeks: Week[];
  problems: { rule: string; count: number }[];
  products: { barcode: string; name: string | null; scans: number; fail: number }[];
  totals: Record<string, number>;
}

const SEG = [
  { k: "pass", label: "rep.s.PASS", cls: "bg-pass" },
  { k: "warn", label: "rep.s.WARN", cls: "bg-warn" },
  { k: "fail", label: "rep.s.FAIL", cls: "bg-fail" },
] as const;

/** Anonymous totals across all users (analysts and admins; computed by analytics_overview in the database). */
export function Analytics() {
  const { t, lang } = useT();
  const [data, setData] = useState<Overview | null>(null);
  const [err, setErr] = useState("");
  const [table, setTable] = useState(false);

  useEffect(() => {
    void supabase().rpc("analytics_overview", { p_weeks: 8 }).then(({ data, error }) => {
      if (error) setErr(error.message); else setData(data as Overview);
    });
  }, []);

  const nf = new Intl.NumberFormat(localeOf(lang));
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });
  const max = Math.max(1, ...(data?.weeks ?? []).map((w) => w.scans));

  return (
    <section className="spot p-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><BarChart3 className="size-4" /> {t("an.title").toUpperCase()}</h2>
      <p className="mt-2 text-[13px] text-ink-dim">{t("an.body")}</p>
      {err && <p className="mt-3 text-[13px] text-fail">{err}</p>}
      {!data && !err && <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-ink-faint" /></div>}
      {data && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(["users", "items", "sharedPrograms", "receipts", "prices", "products", "communityProducts", "pendingLabels"] as const).map((k) => (
              <div key={k} className="rounded-xl border border-line bg-canvas p-3">
                <div className="font-display text-2xl font-bold text-ink num">{nf.format(data.totals[k] ?? 0)}</div>
                <div className="text-[11px] text-ink-faint">{t(`an.t.${k}` as Key)}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 flex items-baseline justify-between gap-3">
            <h3 className="text-[14px] font-medium text-ink">{t("an.weekly")}</h3>
            <button onClick={() => setTable((v) => !v)} className="text-[12px] text-ink-dim underline underline-offset-2 hover:text-ink">{table ? t("an.chart") : t("an.table")}</button>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-dim">
            {SEG.map((s) => <li key={s.k} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${s.cls}`} /> {t(s.label as Key)}</li>)}
          </ul>
          {!data.weeks.length ? <p className="mt-3 text-[13px] text-ink-faint">{t("an.empty")}</p> : table ? (
            <table className="mt-3 w-full text-left text-[12px]">
              <thead className="text-ink-faint"><tr><th className="py-1 font-normal">{t("an.week")}</th><th className="font-normal">{t("an.scans")}</th><th className="font-normal">{t("an.users")}</th>{SEG.map((s) => <th key={s.k} className="font-normal">{t(s.label as Key)}</th>)}</tr></thead>
              <tbody className="divide-y divide-line text-ink num">
                {data.weeks.map((w) => <tr key={w.week}><td className="py-1.5">{day(w.week)}</td><td>{w.scans}</td><td>{w.users}</td><td>{w.pass}</td><td>{w.warn}</td><td>{w.fail}</td></tr>)}
              </tbody>
            </table>
          ) : (
            <div className="mt-3 flex h-40 items-end gap-2 border-b border-line">
              {data.weeks.map((w) => (
                <div key={w.week} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                  <div className="flex w-full max-w-10 flex-col-reverse gap-[2px]" style={{ height: `${(w.scans / max) * 100}%` }}>
                    {SEG.map((s) => w[s.k] > 0 && <span key={s.k} className={`${s.cls} first:rounded-b-none last:rounded-t-[4px]`} style={{ flexGrow: w[s.k] }} />)}
                  </div>
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px] text-ink shadow-lg group-hover:block">
                    <div className="font-medium">{day(w.week)} · {w.scans} {t("an.scans").toLowerCase()}</div>
                    {SEG.map((s) => <div key={s.k} className="text-ink-dim">{t(s.label as Key)}: <span className="text-ink num">{w[s.k]}</span></div>)}
                  </div>
                  <span className="absolute -bottom-5 font-mono text-[10px] text-ink-faint">{day(w.week)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-9 grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-[14px] font-medium text-ink">{t("an.problems")}</h3>
              <ul className="mt-2 space-y-1.5">
                {data.problems.map((p) => (
                  <li key={p.rule} className="text-[12px]">
                    <div className="flex justify-between text-ink-dim"><span className="truncate">{p.rule}</span><span className="text-ink num">{p.count}</span></div>
                    <div className="mt-0.5 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-ink-dim" style={{ width: `${(p.count / Math.max(1, data.problems[0].count)) * 100}%` }} /></div>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-[14px] font-medium text-ink">{t("an.products")}</h3>
              <ul className="mt-2 divide-y divide-line text-[12px]">
                {data.products.map((p) => (
                  <li key={p.barcode} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-ink">{p.name ?? p.barcode}</span>
                    {p.fail > 0 && <span className="text-fail">{p.fail}× {t("rep.s.FAIL")}</span>}
                    <span className="w-8 text-right text-ink num">{p.scans}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
