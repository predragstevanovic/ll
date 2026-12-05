"use client";

import { motion } from "motion/react";
import { BrainCircuit, Database, ScanText, Sparkles, Workflow, Zap } from "lucide-react";
import { useT } from "@/lib/i18n";

/**
 * How a recommendation is produced, layer by layer. Copy stays factual:
 * the on-device reader is a neural network (Tesseract LSTM), the label AI is
 * Anthropic Claude through the paid API key, and every scan enriches the
 * product knowledge base that the rules and future models draw on. Redis
 * (L2, canonical keys + single-flight locks) keeps repeated scans off the model;
 * every scan request runs on its own Java 21 virtual thread (spring.threads.virtual).
 */
const LAYERS = [
  { icon: ScanText, k: "arch.1" },
  { icon: BrainCircuit, k: "arch.2" },
  { icon: Zap, k: "arch.5" },
  { icon: Workflow, k: "arch.6" },
  { icon: Database, k: "arch.3" },
  { icon: Sparkles, k: "arch.4" },
] as const;

export function Architecture() {
  const { t } = useT();
  return (
    <div data-reveal className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {LAYERS.map(({ icon: Icon, k }, i) => (
        <motion.div
          key={k}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ delay: i * 0.08, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="spot relative overflow-hidden p-5"
        >
          <div aria-hidden className="absolute -right-6 -top-6 size-24 rounded-full bg-signal/10 blur-2xl" />
          <div className="flex items-center justify-between">
            <span className="flex size-10 items-center justify-center rounded-xl border border-line bg-canvas"><Icon className="size-5 text-signal-ink" /></span>
            <span className="font-mono text-[11px] text-ink-faint">L{i + 1}</span>
          </div>
          <h4 className="mt-4 text-[16px] font-medium text-ink">{t(`${k}.t`)}</h4>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-dim">{t(`${k}.b`)}</p>
          <p className="mt-3 font-mono text-[10px] tracking-[0.08em] text-ink-faint">{t(`${k}.m`)}</p>
        </motion.div>
      ))}
    </div>
  );
}
