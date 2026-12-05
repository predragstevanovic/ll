"use client";

import type { ScanView, Status } from "./types";

/** Monday 00:00 (local) of the week that contains t. */
export function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** ISO 8601 week number. */
export function isoWeek(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

export interface WeekStats {
  start: number;
  week: number;
  scans: number;
  pass: number; warn: number; fail: number;
  /** Share of products that fit the rules, 0–100 (null with no scans). */
  passPct: number | null;
  avg: { sugarG: number | null; saltG: number | null; saturatedFatG: number | null; energyKcal: number | null };
  problems: { ruleId: string; count: number }[];
  additives: { code: string; count: number }[];
  ultra: number;
}

const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number");
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

export function statsFor(scans: ScanView[], start: number): WeekStats {
  const end = start + 7 * 86_400_000;
  const seen = new Set<string>();
  const list = scans.filter((s) => s.state === "COMPLETE" && s.savedAt >= start && s.savedAt < end && !seen.has(s.clientHash) && seen.add(s.clientHash));
  const count = (st: Status) => list.filter((s) => s.status === st).length;
  const problems = new Map<string, number>();
  const additives = new Map<string, number>();
  for (const s of list) {
    for (const r of s.triggeredRules) if (r.severity !== "PASS") problems.set(r.ruleId, (problems.get(r.ruleId) ?? 0) + 1);
    for (const a of s.additives) additives.set(a.code, (additives.get(a.code) ?? 0) + 1);
  }
  const pass = count("PASS");
  return {
    start, week: isoWeek(start), scans: list.length, pass, warn: count("WARN"), fail: count("FAIL"),
    passPct: list.length ? Math.round((pass / list.length) * 100) : null,
    avg: {
      sugarG: avg(list.map((s) => s.nutrition?.sugarG)), saltG: avg(list.map((s) => s.nutrition?.saltG)),
      saturatedFatG: avg(list.map((s) => s.nutrition?.saturatedFatG)), energyKcal: avg(list.map((s) => s.nutrition?.energyKcal)),
    },
    problems: top(problems, 5).map(([ruleId, count]) => ({ ruleId, count })),
    additives: top(additives, 5).map(([code, count]) => ({ code, count })),
    ultra: list.filter((s) => s.product?.nova === 4).length,
  };
}

/** The last n weeks, oldest first (this week last). */
export function lastWeeks(scans: ScanView[], n = 8, now = Date.now()): WeekStats[] {
  const w0 = weekStart(now);
  return Array.from({ length: n }, (_, i) => statsFor(scans, w0 - (n - 1 - i) * 7 * 86_400_000));
}

/** Weeks in a row (ending with the last finished week, or this one if already met) that reached the goal. */
export function streak(weeks: WeekStats[], goal: number): number {
  let n = 0;
  const list = [...weeks];
  const current = list.pop()!;
  if (current.passPct != null && current.passPct >= goal) n++;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].passPct != null && list[i].passPct! >= goal) n++;
    else break;
  }
  return n;
}
