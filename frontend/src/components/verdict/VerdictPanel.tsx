"use client";

import { useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { BookOpen, Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { sendFeedback } from "@/lib/api";
import type { NutritionFacts, ScanView, TriggeredRule } from "@/lib/types";
import { ScrambleText } from "@/components/motion/ScrambleText";
import { STATUS_STYLE, StatusDot } from "./StatusBadge";

const NUTRIENTS: { key: keyof NutritionFacts; label: string; unit: string }[] = [
  { key: "energyKcal", label: "Energy", unit: "kcal" },
  { key: "fatG", label: "Fat", unit: "g" },
  { key: "saturatedFatG", label: "of which saturates", unit: "g" },
  { key: "carbohydrateG", label: "Carbohydrate", unit: "g" },
  { key: "sugarG", label: "of which sugars", unit: "g" },
  { key: "fiberG", label: "Fibre", unit: "g" },
  { key: "proteinG", label: "Protein", unit: "g" },
  { key: "saltG", label: "Salt", unit: "g" },
];

const TIER = { HIGH: "text-fail border-fail/40", MODERATE: "text-warn border-warn/40", LOW: "text-ink-dim border-line" } as const;

export function VerdictPanel({ scan }: { scan: ScanView }) {
  if (!scan.status) return null;
  const s = STATUS_STYLE[scan.status];
  const hits = scan.triggeredRules.filter((r) => r.severity !== "PASS");
  const notes = scan.triggeredRules.filter((r) => r.severity === "PASS");

  return (
    <motion.div
      key={scan.scanId + scan.source}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="grid gap-px overflow-hidden rounded-[1.25rem] border border-line bg-line lg:grid-cols-[1.1fr_1fr]"
    >
      {/* Verdict */}
      <div className="bg-panel p-6 md:p-8">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
          <span>DETERMINISTIC VERDICT</span>
          {scan.hitlVerified && <span className="border border-pass/40 px-1.5 py-0.5 text-pass">HITL VERIFIED</span>}
          {scan.source === "DEMO" && <span className="border border-warn/40 px-1.5 py-0.5 text-warn">DEMO DATA</span>}
          {scan.source === "L1" && <span className="border border-signal/40 px-1.5 py-0.5 text-signal-ink">L1 · 0 NETWORK</span>}
        </div>

        <div className="mt-6 flex items-end gap-5">
          <ScrambleText text={scan.status} className={clsx("font-display text-7xl font-bold leading-none tracking-[-0.05em] md:text-8xl", s.text)} />
          <span className="mb-2 text-[15px] text-ink-dim">{s.label}</span>
        </div>
        <h3 className="mt-5 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
          {scan.productName || "Unnamed product"}
        </h3>

        <div className="mt-8 divide-y divide-line border-y border-line">
          {hits.length === 0 && (
            <div className="flex items-center gap-3 py-4 text-[14px] text-ink-dim">
              <Check className="size-4 text-pass" /> No rule fired. Every threshold, exclusion and diet check passed.
            </div>
          )}
          {hits.map((r, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.08, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
              <RuleRow rule={r} />
            </motion.div>
          ))}
        </div>

        {notes.length > 0 && (
          <p className="mt-4 text-[13px] text-ink-faint">
            Notes: {notes.map((n) => n.message).join(" · ")}
          </p>
        )}

        <div className="mt-8">
          <div className="mb-3 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
            <BookOpen className="size-3.5" /> GROUNDED EXPLANATION
          </div>
          <p className="text-[17px] leading-relaxed text-ink">{scan.explanation}</p>
          <Feedback scan={scan} />
        </div>
      </div>

      {/* Evidence */}
      <div className="flex flex-col gap-px bg-line">
        <div className="bg-panel p-6 md:p-8">
          <div className="mb-4 font-mono text-[11px] tracking-[0.12em] text-ink-faint">EXTRACTED · PER 100 G</div>
          <table className="w-full text-[14px]">
            <tbody>
              {NUTRIENTS.map((n) => {
                const v = scan.nutrition[n.key];
                const sub = n.label.startsWith("of which");
                return (
                  <tr key={n.key} className="border-b border-line last:border-0">
                    <td className={clsx("py-2", sub ? "pl-4 text-ink-dim" : "text-ink")}>{n.label}</td>
                    <td className="py-2 text-right font-mono text-ink num">
                      {v == null ? <span className="text-ink-faint">n/a</span> : `${v.toFixed(1)} ${n.unit}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex-1 bg-panel p-6 md:p-8">
          <div className="mb-4 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
            ADDITIVES · {scan.additives.length} MATCHED IN KNOWLEDGE BASE
          </div>
          {scan.additives.length === 0 ? (
            <p className="text-[14px] text-ink-faint">No E-numbers from the knowledge base were found on this label.</p>
          ) : (
            <ul className="space-y-4">
              {scan.additives.map((a) => (
                <li key={a.code}>
                  <div className="flex items-center gap-2">
                    <span className={clsx("rounded-md border px-1.5 py-0.5 font-mono text-[11px]", TIER[a.riskTier])}>{a.code}</span>
                    <span className="text-[14px] text-ink">{a.canonicalName}</span>
                    <span className={clsx("ml-auto font-mono text-[10px] tracking-[0.1em]", TIER[a.riskTier].split(" ")[0])}>{a.riskTier}</span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-dim">{a.summary}</p>
                  <p className="mt-1 font-mono text-[11px] text-ink-faint">↳ {a.sourceCitation}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 border-t border-line pt-4">
            <div className="mb-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">INGREDIENTS</div>
            <p className="text-[13px] leading-relaxed text-ink-dim">{scan.ingredients.join(", ") || "—"}</p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function RuleRow({ rule }: { rule: TriggeredRule }) {
  const actual = parseFloat(rule.actual);
  const limit = parseFloat(rule.threshold);
  const numeric = Number.isFinite(actual) && Number.isFinite(limit) && limit > 0;
  const pct = numeric ? Math.min(100, (actual / Math.max(actual, limit * 1.25)) * 100) : 0;
  const limitPct = numeric ? (limit / Math.max(actual, limit * 1.25)) * 100 : 0;
  return (
    <div className="py-4">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[15px] text-ink">{rule.message}</span>
        <StatusDot status={rule.severity} />
      </div>
      {numeric ? (
        <div className="mt-3">
          <div className="relative h-1.5 bg-line">
            <motion.div
              className={clsx("h-full", STATUS_STYLE[rule.severity].bg)}
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
            />
            <span className="absolute -top-1 h-3.5 w-px bg-ink" style={{ left: `${limitPct}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] text-ink-faint num">
            <span>actual {rule.actual}</span>
            <span>limit {rule.threshold}</span>
          </div>
        </div>
      ) : (
        <div className="mt-1 font-mono text-[11px] text-ink-faint">{rule.actual} · {rule.threshold}</div>
      )}
    </div>
  );
}

function Feedback({ scan }: { scan: ScanView }) {
  const [sent, setSent] = useState<1 | -1 | null>(null);
  const disabled = scan.source === "DEMO" || sent !== null;
  const send = (v: 1 | -1) => {
    setSent(v);
    sendFeedback(scan.scanId, v).catch(() => {});
  };
  return (
    <div className="mt-5 flex items-center gap-3 font-mono text-[11px] tracking-[0.1em] text-ink-faint">
      <span>{sent ? "THANKS — LOGGED FOR DRIFT REVIEW" : "WAS THIS EXPLANATION ACCURATE?"}</span>
      {[1, -1].map((v) => {
        const Icon = v === 1 ? ThumbsUp : ThumbsDown;
        return (
          <button
            key={v}
            aria-label={v === 1 ? "Accurate" : "Inaccurate"}
            disabled={disabled}
            onClick={() => send(v as 1 | -1)}
            className={clsx("rounded-full border p-1.5 transition", sent === v ? "border-signal text-signal-ink" : "border-line hover:border-line-strong hover:text-ink", disabled && sent !== v && "opacity-40")}
          >
            <Icon className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}
