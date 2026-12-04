"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { useT, type Key } from "@/lib/i18n";
import { evaluateSubject, type Subject } from "@/lib/subject";
import type { NutritionFacts, RuleProfile } from "@/lib/types";
import { STATUS_STYLE } from "./StatusBadge";

const ROWS: { key: keyof NutritionFacts; unit: string }[] = [
  { key: "energyKcal", unit: "kcal" },
  { key: "sugarG", unit: "g" },
  { key: "saturatedFatG", unit: "g" },
  { key: "saltG", unit: "g" },
  { key: "fiberG", unit: "g" },
  { key: "proteinG", unit: "g" },
];
const HIGHER_IS_BETTER = new Set<keyof NutritionFacts>(["fiberG", "proteinG"]);

/** Side-by-side, re-evaluated live with the current rules. Best value per row is highlighted. */
export function CompareTable({ subjects, rules, onRemove }: { subjects: Subject[]; rules: RuleProfile; onRemove: (s: Subject) => void }) {
  const { t } = useT();
  if (subjects.length === 0) return null;
  const scans = subjects.map((s) => evaluateSubject(s, rules));
  return (
    <div data-reveal className="spot mt-5 overflow-x-auto p-6 md:p-8">
      <div className="mb-5 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
        {t("cmp.title", { n: scans.length })} {scans.length < 2 && t("cmp.addMore")}
      </div>
      <table className="w-full min-w-[480px] text-[14px]">
        <thead>
          <tr>
            <th className="w-32" />
            {scans.map((s, i) => (
              <th key={i} className="px-3 pb-4 text-left align-bottom font-normal">
                <div className="flex items-start justify-between gap-2">
                  <span className="line-clamp-2 text-ink">{s.productName}</span>
                  <button aria-label={t("cmp.remove", { x: s.productName ?? "" })} onClick={() => onRemove(subjects[i])} className="shrink-0 rounded-full p-1 text-ink-faint hover:text-ink"><X className="size-3.5" /></button>
                </div>
                {s.status && <div className={clsx("mt-1 font-display text-2xl font-bold", STATUS_STYLE[s.status].text)}>{s.status}</div>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => {
            const vals = scans.map((s) => s.nutrition[r.key]);
            const known = vals.filter((v): v is number => v != null);
            const best = known.length > 1 ? (HIGHER_IS_BETTER.has(r.key) ? Math.max(...known) : Math.min(...known)) : null;
            return (
              <tr key={r.key} className="border-t border-line">
                <td className="py-2.5 text-ink-dim">{t(`nut.${r.key}` as Key)}</td>
                {vals.map((v, i) => (
                  <td key={i} className={clsx("px-3 py-2.5 font-mono num", v != null && v === best ? "font-semibold text-pass" : "text-ink")}>
                    {v == null ? "n/a" : `${v.toFixed(1)} ${r.unit}`}
                  </td>
                ))}
              </tr>
            );
          })}
          <tr className="border-t border-line">
            <td className="py-2.5 text-ink-dim">Nutri-Score</td>
            {scans.map((s, i) => <td key={i} className="px-3 py-2.5 font-mono uppercase text-ink">{s.product?.nutriscore ?? "n/a"}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
