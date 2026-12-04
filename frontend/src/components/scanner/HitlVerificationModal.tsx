"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ShieldAlert } from "lucide-react";
import type { FieldConfidence, NutritionFacts } from "@/lib/types";

const FIELDS: { key: keyof NutritionFacts; conf: keyof FieldConfidence; label: string }[] = [
  { key: "sugarG", conf: "sugar", label: "Sugar" },
  { key: "saltG", conf: "salt", label: "Salt" },
  { key: "saturatedFatG", conf: "saturatedFat", label: "Saturated fat" },
];

export const HITL_THRESHOLD = 0.82;

/** Human-in-the-loop gate: low-confidence OCR values must be confirmed before a verdict is locked. */
export function HitlVerificationModal({ open, nutrition, confidence, busy, onConfirm }: {
  open: boolean;
  nutrition: NutritionFacts;
  confidence: FieldConfidence;
  busy: boolean;
  onConfirm: (n: NutritionFacts) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(FIELDS.map((f) => [f.key, nutrition[f.key] == null ? "" : String(nutrition[f.key])])),
  );

  const submit = () => {
    const next = { ...nutrition };
    for (const f of FIELDS) {
      const raw = values[f.key]?.trim().replace(",", ".");
      next[f.key] = raw === "" ? null : Number(raw);
    }
    onConfirm(next);
  };

  const invalid = FIELDS.some((f) => values[f.key] !== "" && !Number.isFinite(Number(values[f.key]?.replace(",", "."))));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-canvas/80 backdrop-blur-sm md:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hitl-title"
            className="ticks w-full max-w-md border border-warn/50 bg-panel p-6"
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.5 }}
          >
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-warn">
              <ShieldAlert className="size-4" /> HITL VERIFICATION GATE
            </div>
            <h3 id="hitl-title" className="mt-3 font-display text-2xl font-bold tracking-[-0.03em]">
              Check these numbers
            </h3>
            <p className="mt-2 text-[14px] text-ink-dim">
              Some values were hard to read. The verdict stays unlocked until you confirm or correct them against the pack.
            </p>

            <div className="mt-6 space-y-4">
              {FIELDS.map((f) => {
                const c = confidence[f.conf];
                const low = c < HITL_THRESHOLD;
                return (
                  <label key={f.key} className="block">
                    <div className="mb-1.5 flex items-center justify-between text-[13px]">
                      <span className={low ? "text-warn" : "text-ink"}>{f.label} · per 100 g</span>
                      <span className="font-mono text-ink-faint num">CONF {c.toFixed(2)}</span>
                    </div>
                    <div className="mb-2 h-0.5 bg-line">
                      <div className={low ? "h-full bg-warn" : "h-full bg-pass"} style={{ width: `${c * 100}%` }} />
                    </div>
                    <input
                      inputMode="decimal"
                      value={values[f.key]}
                      onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                      placeholder="not on label"
                      className="h-11 w-full border border-line bg-canvas px-3 font-mono text-[15px] text-ink num focus:border-signal focus:outline-none"
                    />
                  </label>
                );
              })}
            </div>

            <button
              onClick={submit}
              disabled={busy || invalid}
              className="mt-6 h-12 w-full bg-signal font-medium text-canvas transition hover:brightness-110 disabled:opacity-50"
            >
              {busy ? "Locking verdict…" : "Confirm & lock verdict"}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
