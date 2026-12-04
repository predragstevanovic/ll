"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { LabelStreams } from "@/components/fx/LabelStreams";
import { CountUp } from "@/components/motion/CountUp";
import { Magnetic } from "@/components/motion/Magnetic";
import { MaskedReveal } from "@/components/motion/MaskedReveal";

const STATS = [
  { value: 0, label: "thresholds decided by an LLM" },
  { value: 3, label: "cache tiers before a model call" },
  { value: 15, prefix: "<", suffix: "ms", label: "re-open from device" },
  { value: 0.82, decimals: 2, label: "confidence floor for HITL" },
];

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const textY = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const fieldY = useTransform(scrollYProgress, [0, 1], [0, -80]);
  const lensScale = useTransform(scrollYProgress, [0, 1], [1, 1.35]);

  return (
    <section ref={ref} id="top" className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <div aria-hidden className="grid-lines absolute inset-0" />
      <div aria-hidden className="orb orb-signal left-[45%] top-[6%] h-[720px] w-[720px]" />
      <div aria-hidden className="orb orb-soft -left-40 top-[40%] h-[600px] w-[600px]" />

      <motion.div aria-hidden style={{ y: fieldY }} className="absolute inset-0">
        <LabelStreams className="h-full w-full opacity-70 md:opacity-100" />
      </motion.div>

      {/* the lens: every stream converges here */}
      <motion.div
        aria-hidden
        style={{ scale: lensScale }}
        className="pointer-events-none absolute left-1/2 top-[30%] -translate-x-1/2 -translate-y-1/2 md:left-[72%] md:top-[46%]"
      >
        <div className="absolute inset-0 -m-12 rounded-full bg-[radial-gradient(circle,rgb(160_241_16/0.2),transparent_70%)] blur-xl" />
        <div className="relative rounded-2xl border border-line bg-canvas/60 p-5 backdrop-blur-md">
          <LogoMark draw size={84} className="text-ink lg:size-[104px]" />
        </div>
      </motion.div>

      <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-canvas" />

      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-end px-5 pb-16 pt-[44svh] md:items-center md:px-8 md:pt-28"
      >
        <div className="intro max-w-3xl">
          <span className="eyebrow">Deterministic-first label intelligence</span>

          <h1 className="mt-8 font-display text-[clamp(2.6rem,6.2vw,5.5rem)] font-bold leading-[0.93] tracking-[-0.045em]">
            <MaskedReveal
              delay={0.2}
              lines={[
                <span key="a" className="text-gradient">Own your label data.</span>,
                <span key="b" className="text-ink/45">
                  Deterministically <span className="text-shimmer">verified.</span>
                </span>,
              ]}
            />
          </h1>

          <p className="mt-8 max-w-xl text-base leading-relaxed text-ink-dim md:text-lg">
            Photograph any food or supplement label. <span className="text-ink">Your rules decide the verdict</span>,
            never a model&apos;s guess. AI only reads the label and explains the result, citing its sources.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Magnetic>
              <a href="#scanner" className="btn-signal">
                Scan a label <ArrowRight className="size-4" />
              </a>
            </Magnetic>
            <Magnetic strength={0.2}>
              <a href="#harness" className="btn-ghost">How it works</a>
            </Magnetic>
          </div>
        </div>
      </motion.div>

      <div className="relative z-10 border-t border-line bg-canvas/50 backdrop-blur-sm">
        <div className="mx-auto grid max-w-7xl grid-cols-2 px-5 md:grid-cols-4 md:px-8">
          {STATS.map((s, i) => (
            <div key={s.label} data-reveal style={{ "--d": `${i * 90}ms` } as React.CSSProperties} className="border-line py-6 pr-4 md:border-r md:pl-6 md:first:pl-0 md:last:border-r-0">
              <CountUp value={s.value} decimals={s.decimals} prefix={s.prefix} suffix={s.suffix} className="font-display text-3xl font-bold tracking-[-0.04em] text-ink num md:text-4xl" />
              <div className="mt-2 font-mono text-[11px] leading-relaxed tracking-[0.06em] text-ink-faint">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <a
        href="#scanner"
        aria-label="Scroll to scanner"
        className="absolute bottom-32 right-8 z-10 hidden size-12 items-center justify-center rounded-full border border-line text-ink-dim transition-colors hover:border-signal hover:text-signal-ink lg:flex"
      >
        <ArrowDown className="size-4 animate-bounce" />
      </a>
    </section>
  );
}
