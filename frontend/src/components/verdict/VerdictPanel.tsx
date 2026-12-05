"use client";

import { useState } from "react";
import clsx from "clsx";
import { motion } from "motion/react";
import { BookOpen, Check, Loader2, MessageCircleQuestion, ThumbsDown, ThumbsUp, Volume2, VolumeX } from "lucide-react";
import { sendFeedback } from "@/lib/api";
import { hasKey, useT, type Key } from "@/lib/i18n";
import { ruleText, summarize } from "@/lib/ruleText";
import type { NutritionFacts, ScanView, TriggeredRule, RuleProfile } from "@/lib/types";
import { ScrambleText } from "@/components/motion/ScrambleText";
import { AtAGlance, NutriScore, ProductHeader, VerdictActions } from "./ProductInsights";
import { gradeOf } from "@/lib/nutriscore";
import { setSettings, useSettings } from "@/lib/settings";
import { speak, stopSpeaking, verdictSpeech, voiceSupported } from "@/lib/voice";
import { STATUS_STYLE, StatusDot } from "./StatusBadge";

const NUTRIENTS: { key: keyof NutritionFacts; label: Key; unit: string; sub?: boolean }[] = [
  { key: "energyKcal", label: "nut.energyKcal", unit: "kcal" },
  { key: "fatG", label: "nut.fatG", unit: "g" },
  { key: "saturatedFatG", label: "nut.ofWhichSat", unit: "g", sub: true },
  { key: "carbohydrateG", label: "nut.carbohydrateG", unit: "g" },
  { key: "sugarG", label: "nut.ofWhichSugar", unit: "g", sub: true },
  { key: "fiberG", label: "nut.fiberG", unit: "g" },
  { key: "proteinG", label: "nut.proteinG", unit: "g" },
  { key: "saltG", label: "nut.saltG", unit: "g" },
];

const TIER = { HIGH: "text-fail border-fail/40", MODERATE: "text-warn border-warn/40", LOW: "text-ink-dim border-line" } as const;

export function VerdictPanel({ scan, rules, inCompare = false, onCompare }: { scan: ScanView; rules?: RuleProfile; inCompare?: boolean; onCompare?: () => void }) {
  const { t } = useT();
  if (!scan.status) return null;
  const s = STATUS_STYLE[scan.status];
  const local = scan.source === "OFF" || scan.source === "MANUAL";
  const explanation = local ? summarize(scan, t) : scan.explanation;
  const hits = scan.triggeredRules.filter((r) => r.severity !== "PASS");
  const grade = gradeOf(scan);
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
          <span>{t("v.kicker")}</span>
          {scan.hitlVerified && <span className="border border-pass/40 px-1.5 py-0.5 text-pass">{t("v.hitl")}</span>}
          {scan.source === "L1" && <span className="border border-signal/40 px-1.5 py-0.5 text-signal-ink">{t("v.l1")}</span>}
          {scan.source === "OFF" && scan.subject?.kind === "off" && scan.subject.product.ll_source ? (
            <span className="border border-signal/40 px-1.5 py-0.5 text-signal-ink">{t(scan.subject.product.ll_source === "community" ? "cm.source" : scan.subject.product.ll_source === "offline" ? "cm.offline" : "cm.cache").toUpperCase()}</span>
          ) : scan.source === "OFF" && <span className="border border-pass/40 px-1.5 py-0.5 text-pass">{t("v.off")}</span>}
          {scan.source === "MANUAL" && <span className="border border-signal/40 px-1.5 py-0.5 text-signal-ink">{t("v.manual")}</span>}
          <VoiceToggle scan={scan} />
        </div>

        <div className="mt-6 flex items-end gap-5">
          <ScrambleText text={scan.status} className={clsx("font-display text-7xl font-bold leading-none tracking-[-0.05em] md:text-8xl", s.text)} />
          <span className="mb-2 text-[15px] text-ink-dim">{t(`status.${scan.status}`)}</span>
        </div>
        <h3 className="mt-5 font-display text-2xl font-medium tracking-[-0.02em] text-ink">
          {scan.productName || t("v.unnamed")}
        </h3>
        {scan.product ? <ProductHeader product={scan.product} grade={grade} /> : grade && <div className="mt-5"><NutriScore {...grade} /></div>}
        <AtAGlance scan={scan} />

        <div className="mt-8 divide-y divide-line border-y border-line">
          {hits.length === 0 && (
            <div className="flex items-center gap-3 py-4 text-[14px] text-ink-dim">
              <Check className="size-4 text-pass" /> {t("v.noRule")}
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
            {t("v.notes")}: {notes.map((n) => ruleText(n, t)).join(" · ")}
          </p>
        )}

        <div className="mt-8">
          <div className="mb-3 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
            <BookOpen className="size-3.5" /> {local ? t("v.plain") : t("v.grounded")}
          </div>
          <p className="text-[17px] leading-relaxed text-ink">{explanation}</p>
          {scan.subject?.kind === "manual" && scan.subject.entry.note && <LabelNote note={scan.subject.entry.note} />}
          {(scan.source === "NETWORK" || scan.source === "L1") && <Feedback scan={scan} />}
          <VerdictActions scan={scan} rules={rules} explanation={explanation ?? ""} inCompare={inCompare} onCompare={onCompare} />
        </div>
      </div>

      {/* Evidence */}
      <div className="flex flex-col gap-px bg-line">
        <div className="bg-panel p-6 md:p-8">
          <div className="mb-4 font-mono text-[11px] tracking-[0.12em] text-ink-faint">{scan.source === "OFF" ? t("v.sourceOff") : scan.source === "MANUAL" ? t("v.sourceManual") : t("v.sourceAi")} · {t("v.per100")}</div>
          <table className="w-full text-[14px]">
            <tbody>
              {NUTRIENTS.map((n) => {
                const v = scan.nutrition[n.key];
                const sub = !!n.sub;
                return (
                  <tr key={n.key} className="border-b border-line last:border-0">
                    <td className={clsx("py-2", sub ? "pl-4 text-ink-dim" : "text-ink")}>{t(n.label)}</td>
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
            {t("v.additives", { n: scan.additives.length })}
          </div>
          {scan.additives.length === 0 ? (
            <p className="text-[14px] text-ink-faint">{t("v.noAdditives")}</p>
          ) : (
            <ul className="space-y-4">
              {scan.additives.map((a) => (
                <li key={a.code}>
                  <div className="flex items-center gap-2">
                    <span className={clsx("rounded-md border px-1.5 py-0.5 font-mono text-[11px]", TIER[a.riskTier])}>{a.code}</span>
                    <span className="text-[14px] text-ink">{a.canonicalName}</span>
                    <span className={clsx("ml-auto font-mono text-[10px] tracking-[0.1em]", TIER[a.riskTier].split(" ")[0])}>{t(`tier.${a.riskTier}`)}</span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-dim">{a.summary}</p>
                  <p className="mt-1 font-mono text-[11px] text-ink-faint">↳ {a.sourceCitation}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 border-t border-line pt-4">
            <div className="mb-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">{t("v.ingredients")}</div>
            <p className="text-[13px] leading-relaxed text-ink-dim">{scan.ingredients.join(", ") || "—"}</p>
            {scan.product && (scan.product.allergens.length > 0 || scan.product.traces.length > 0) && (
              <p className="mt-3 text-[13px] text-ink-dim">
                {scan.product.allergens.length > 0 && <>{t("v.allergens")}: <span className="text-ink">{scan.product.allergens.map((a) => tAllergen(a, t)).join(", ")}</span>. </>}
                {scan.product.traces.length > 0 && <>{t("v.mayContain")}: <span className="text-ink">{scan.product.traces.map((a) => tAllergen(a, t)).join(", ")}</span>.</>}
              </p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function tAllergen(id: string, t: ReturnType<typeof useT>["t"]) {
  const key = `allergen.${id}`;
  return hasKey(key) ? t(key) : id;
}

function RuleRow({ rule }: { rule: TriggeredRule }) {
  const { t } = useT();
  const actual = parseFloat(rule.actual);
  const limit = parseFloat(rule.threshold);
  const numeric = Number.isFinite(actual) && Number.isFinite(limit) && limit > 0;
  const pct = numeric ? Math.min(100, (actual / Math.max(actual, limit * 1.25)) * 100) : 0;
  const limitPct = numeric ? (limit / Math.max(actual, limit * 1.25)) * 100 : 0;
  return (
    <div className="py-4">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[15px] text-ink">{ruleText(rule, t)}</span>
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
            <span>{t("v.actual", { x: rule.actual })}</span>
            <span>{t("v.limit", { x: rule.threshold })}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Feedback({ scan }: { scan: ScanView }) {
  const { t } = useT();
  const [sent, setSent] = useState<1 | -1 | null>(null);
  const disabled = sent !== null;
  const send = (v: 1 | -1) => {
    setSent(v);
    sendFeedback(scan.scanId, v).catch(() => {});
  };
  return (
    <div className="mt-5 flex items-center gap-3 font-mono text-[11px] tracking-[0.1em] text-ink-faint">
      <span>{sent ? t("v.feedbackThanks") : t("v.feedbackQ")}</span>
      {[1, -1].map((v) => {
        const Icon = v === 1 ? ThumbsUp : ThumbsDown;
        return (
          <button
            key={v}
            aria-label={v === 1 ? t("v.accurate") : t("v.inaccurate")}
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

/** The answer to a question asked while entering the label, kept with the label. */
function LabelNote({ note }: { note: { q: string; a: string | null; failed?: boolean } }) {
  const { t } = useT();
  return (
    <div className="mt-5 rounded-xl border border-signal/40 bg-signal/5 p-4">
      <div className="mb-2 flex items-center gap-1.5 font-mono text-[11px] tracking-[0.12em] text-signal-ink">
        <MessageCircleQuestion className="size-3.5" /> {t("v.note")}
      </div>
      <p className="text-[14px] font-medium text-ink">{note.q}</p>
      {note.a == null ? (
        <p className="mt-1.5 flex items-center gap-2 text-[14px] text-ink-dim"><Loader2 className="size-4 animate-spin" /> {t("v.noteWait")}</p>
      ) : (
        <p className="mt-1.5 text-[14px] leading-relaxed text-ink-dim">{note.failed ? t("v.noteFailed") : note.a}</p>
      )}
    </div>
  );
}

/** Speaker button: turns the spoken verdict on (and says this one) or off. */
function VoiceToggle({ scan }: { scan: ScanView }) {
  const { t, lang } = useT();
  const { voice } = useSettings();
  if (!voiceSupported()) return null;
  return (
    <button
      onClick={() => {
        if (voice) { stopSpeaking(); setSettings({ voice: false }); }
        else { setSettings({ voice: true }); speak(verdictSpeech(scan, t), lang); }
      }}
      aria-pressed={!!voice}
      title={t(voice ? "vo.off" : "vo.on")}
      className={clsx("ml-auto inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-sans text-[12px] tracking-normal transition", voice ? "border-signal bg-signal/15 text-signal-ink" : "border-line text-ink-dim hover:text-ink")}
    >
      {voice ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />} {t("vo.label")}
    </button>
  );
}
