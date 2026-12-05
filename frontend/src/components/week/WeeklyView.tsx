"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, Flame, Loader2, Mail, Sparkles, Target } from "lucide-react";
import { apiConfigured, weeklyInsight } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localeOf, useT, type Key } from "@/lib/i18n";
import * as l1 from "@/lib/l1-cache";
import { ruleText } from "@/lib/ruleText";
import { setSettings, useSettings } from "@/lib/settings";
import type { ScanView } from "@/lib/types";
import { lastWeeks, streak, type WeekStats } from "@/lib/weekly";
import { MyCoach } from "@/components/coach/MyCoach";

const NUTS = [["sugarG", "g", "wk.sugar"], ["saltG", "g", "wk.salt"], ["saturatedFatG", "g", "wk.satFat"], ["energyKcal", "kcal", "wk.energy"]] as const;

/** This week at a glance: how much of what you scanned fits your rules, the trend, a goal and an AI note. */
export function WeeklyView() {
  const { t, lang } = useT();
  const { session } = useAuth();
  const settings = useSettings();
  const [scans, setScans] = useState<ScanView[] | null>(null);
  const [note, setNote] = useState<string>("");
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    const load = () => void l1.recentScans().then(setScans).catch(() => setScans([]));
    load();
    window.addEventListener("ll:recent", load);
    return () => window.removeEventListener("ll:recent", load);
  }, []);

  const weeks = useMemo(() => (scans ? lastWeeks(scans, 8) : []), [scans]);
  const cur = weeks.at(-1);
  const prev = weeks.at(-2);
  const goal = settings.goal;
  const run = weeks.length ? streak(weeks, goal) : 0;
  const day = (ms: number) => new Date(ms).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });

  const writeNote = async () => {
    if (!cur) return;
    setNoteBusy(true);
    try {
      const r = await weeklyInsight({ ...compact(cur), previousWeek: prev ? compact(prev) : null, goalPct: goal, streakWeeks: run });
      setNote(r.text);
    } catch { setNote(t("wk.noteErr")); }
    setNoteBusy(false);
  };

  return (
    <div className="mx-auto max-w-5xl px-5 pb-40 pt-28 md:px-8">
      <span className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">{t("wk.kicker").toUpperCase()}</span>
      <h1 className="mt-2 font-display text-4xl font-bold tracking-[-0.03em] text-ink">{t("wk.title")}</h1>
      {cur && <p className="mt-2 text-[15px] text-ink-dim">{t("wk.range", { w: cur.week, a: day(cur.start), b: day(cur.start + 6 * 86_400_000) })}</p>}

      {!scans ? <div className="flex justify-center py-20"><Loader2 className="size-6 animate-spin text-ink-faint" /></div> : !cur ? null : (
        <>
          <div className="mt-8 grid gap-4 md:grid-cols-[1.1fr_1fr]">
            <section className="spot p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
                <div>
                  <div className="font-display text-6xl font-bold tracking-[-0.04em] text-ink num">{cur.passPct ?? "–"}<span className="text-3xl text-ink-faint">%</span></div>
                  <div className="mt-1 text-[13px] text-ink-dim">{t("wk.passShare")}</div>
                  {prev?.passPct != null && cur.passPct != null && (
                    <div className={clsx("mt-2 inline-flex items-center gap-1 text-[13px]", cur.passPct >= prev.passPct ? "text-pass" : "text-fail")}>
                      {cur.passPct >= prev.passPct ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
                      {t("wk.vsPrev", { n: Math.abs(cur.passPct - prev.passPct) })}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[13px] sm:ml-auto sm:grid-cols-1 sm:text-right">
                  <span className="text-ink-dim">{t("wk.scans")}: <b className="text-ink num">{cur.scans}</b></span>
                  <span className="text-pass">{t("rep.s.PASS")}: <b className="num">{cur.pass}</b></span>
                  <span className="text-warn">{t("rep.s.WARN")}: <b className="num">{cur.warn}</b></span>
                  <span className="text-fail">{t("rep.s.FAIL")}: <b className="num">{cur.fail}</b></span>
                </div>
              </div>
              {!cur.scans && <p className="mt-4 text-[13px] text-ink-faint">{t("wk.empty")}</p>}
              <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-line pt-4">
                <label className="flex flex-1 items-center gap-3 text-[13px] text-ink-dim">
                  <Target className="size-4 shrink-0 text-signal-ink" />
                  <span className="shrink-0">{t("wk.goal")}</span>
                  <input type="range" min={30} max={100} step={5} value={goal} onChange={(e) => setSettings({ goal: Number(e.target.value) })} className="min-w-24 flex-1 accent-[var(--color-signal)]" aria-label={t("wk.goal")} />
                  <b className="w-10 text-ink num">{goal}%</b>
                </label>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-panel-2 px-3 py-1 text-[13px] text-ink"><Flame className={clsx("size-4", run ? "text-warn" : "text-ink-faint")} /> {t("wk.streak", { n: run })}</span>
              </div>
            </section>

            <section className="spot p-6">
              <h2 className="text-[14px] font-medium text-ink">{t("wk.avg")}</h2>
              <ul className="mt-3 divide-y divide-line">
                {NUTS.map(([k, unit, label]) => {
                  const v = cur.avg[k], p = prev?.avg[k];
                  return (
                    <li key={k} className="flex items-center justify-between py-2 text-[14px]">
                      <span className="text-ink-dim">{t(label)}</span>
                      <span className="flex items-center gap-2">
                        {v != null && p != null && v !== p && <span className={clsx("text-[12px]", v < p ? "text-pass" : "text-fail")}>{v < p ? "↓" : "↑"} {Math.abs(Math.round((v - p) * 10) / 10)}</span>}
                        <b className="text-ink num">{v ?? "–"}</b> <span className="text-[12px] text-ink-faint">{unit}/100 g</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {cur.ultra > 0 && <p className="mt-2 text-[12px] text-ink-dim">{t("wk.ultra", { n: cur.ultra })}</p>}
            </section>
          </div>

          <section className="spot mt-4 p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[14px] font-medium text-ink">{t("wk.trend")}</h2>
              <span className="flex items-center gap-1.5 text-[12px] text-ink-faint"><span className="h-0 w-4 border-t-2 border-dashed border-ink-faint" /> {t("wk.goalLine", { n: goal })}</span>
            </div>
            <Trend weeks={weeks} goal={goal} day={day} t={t} />
          </section>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <section className="spot p-6">
              <h2 className="text-[14px] font-medium text-ink">{t("wk.problems")}</h2>
              {!cur.problems.length ? <p className="mt-2 text-[13px] text-ink-faint">{t("wk.none")}</p> : (
                <ul className="mt-2 space-y-1.5 text-[13px]">
                  {cur.problems.map((p) => <li key={p.ruleId} className="flex justify-between"><span className="text-ink-dim">{ruleText({ ruleId: p.ruleId, severity: "WARN", message: p.ruleId, actual: "", threshold: "" }, t).split(":")[0]}</span><b className="text-ink num">{p.count}×</b></li>)}
                </ul>
              )}
              {cur.additives.length > 0 && (
                <>
                  <h3 className="mt-4 text-[13px] text-ink-dim">{t("wk.additives")}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{cur.additives.map((a) => <span key={a.code} className="rounded-md bg-panel-2 px-2 py-0.5 font-mono text-[12px] text-ink">{a.code} · {a.count}</span>)}</div>
                </>
              )}
            </section>

            <section className="spot p-6">
              <h2 className="flex items-center gap-2 text-[14px] font-medium text-ink"><Sparkles className="size-4 text-signal-ink" /> {t("wk.note")}</h2>
              {note ? <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{note}</p> : <p className="mt-2 text-[13px] text-ink-dim">{t("wk.noteHint")}</p>}
              {apiConfigured && cur.scans > 0 && (
                <button onClick={writeNote} disabled={noteBusy} className="btn-ghost mt-3 h-10 px-4 text-[14px]">
                  {noteBusy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {note ? t("wk.noteAgain") : t("wk.noteMake")}
                </button>
              )}
              {session && (
                <label className="mt-5 flex items-start gap-3 border-t border-line pt-4 text-[13px] text-ink-dim">
                  <input type="checkbox" checked={settings.weeklyEmail} onChange={(e) => setSettings({ weeklyEmail: e.target.checked, lang })} className="mt-0.5 size-4 accent-[var(--color-signal)]" />
                  <span><span className="flex items-center gap-1.5 text-ink"><Mail className="size-4" /> {t("wk.email")}</span>{t("wk.emailHint")}</span>
                </label>
              )}
            </section>
          </div>
          <MyCoach />
        </>
      )}
    </div>
  );
}

function compact(w: WeekStats) {
  return { week: w.week, scans: w.scans, pass: w.pass, warn: w.warn, fail: w.fail, passPct: w.passPct, averagesPer100g: w.avg, topProblems: w.problems, topAdditives: w.additives, ultraProcessed: w.ultra };
}

function Trend({ weeks, goal, day, t }: { weeks: WeekStats[]; goal: number; day: (ms: number) => string; t: (k: Key, v?: Record<string, string | number>) => string }) {
  return (
    <div className="relative mt-4 h-44 border-b border-line">
      <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ink-faint/60" style={{ bottom: `${goal}%` }} />
      <div className="absolute inset-0 flex items-end gap-2">
        {weeks.map((w, i) => (
          <div key={w.start} className="group relative flex h-full flex-1 flex-col items-center justify-end">
            {w.passPct == null ? <span className="mb-1 h-1 w-full max-w-10 rounded-full bg-line" /> : (
              <span
                className={clsx("w-full max-w-10 rounded-t-[4px]", i === weeks.length - 1 ? "bg-signal" : "bg-ink-dim/50", w.passPct >= goal && i !== weeks.length - 1 && "bg-pass/70")}
                style={{ height: `${Math.max(w.passPct, 2)}%` }}
              />
            )}
            <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px] text-ink shadow-lg group-hover:block">
              <div className="font-medium">{t("wk.weekN", { n: w.week })} · {day(w.start)}</div>
              <div className="text-ink-dim">{w.passPct == null ? t("wk.noScans") : `${w.passPct}% · ${w.scans} ${t("wk.scans").toLowerCase()}`}</div>
            </div>
            <span className="absolute -bottom-5 font-mono text-[10px] text-ink-faint">{day(w.start)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
