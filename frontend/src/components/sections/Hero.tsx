import { ArrowDownRight } from "lucide-react";
import { FadeUp, MaskedReveal } from "@/components/motion/MaskedReveal";

const STATS = [
  ["0", "thresholds decided by an LLM"],
  ["3", "cache tiers before a model call"],
  ["<15ms", "re-open from device"],
  ["0.82", "confidence floor for HITL"],
];

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0" />
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-signal/[0.06] blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-5 pb-20 pt-16 md:px-8 md:pb-28 md:pt-28">
        <FadeUp className="mb-8 inline-flex items-center gap-3 border border-line bg-panel/60 px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] text-ink-dim">
          <span className="size-1.5 rounded-full bg-signal" />
          DETERMINISTIC-FIRST LABEL INTELLIGENCE
        </FadeUp>

        <h1 className="font-display text-[clamp(2.75rem,8vw,7.5rem)] font-bold leading-[0.92] tracking-[-0.045em] text-ink">
          <MaskedReveal
            lines={[
              "Own your label data.",
              <span key="l2" className="text-ink-dim">
                Deterministically <span className="text-signal">verified.</span>
              </span>,
            ]}
          />
        </h1>

        <FadeUp delay={0.35} className="mt-10 grid gap-10 md:grid-cols-[1fr_auto] md:items-end">
          <p className="max-w-xl text-[18px] leading-relaxed text-ink-dim">
            Photograph any food or supplement label. Your rules decide the verdict, never a model&apos;s guess.
            AI only reads the label and explains the result, citing its sources.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="#scanner" className="group inline-flex h-12 items-center gap-2 bg-signal px-6 font-medium text-canvas transition hover:brightness-110">
              Scan a label
              <ArrowDownRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:translate-y-0.5" />
            </a>
            <a href="#harness" className="inline-flex h-12 items-center border border-line-strong px-6 font-medium text-ink transition hover:border-ink">
              How it works
            </a>
          </div>
        </FadeUp>

        <FadeUp delay={0.5} className="mt-20 grid grid-cols-2 border-t border-line md:grid-cols-4">
          {STATS.map(([n, l]) => (
            <div key={l} className="border-b border-line py-6 pr-6 md:border-b-0 md:border-r md:pl-6 md:first:pl-0 md:last:border-r-0">
              <div className="font-display text-4xl font-bold tracking-[-0.04em] text-ink num">{n}</div>
              <div className="mt-2 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-ink-faint">{l}</div>
            </div>
          ))}
        </FadeUp>
      </div>
    </section>
  );
}
