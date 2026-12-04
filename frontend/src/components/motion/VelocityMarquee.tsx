"use client";

import { useRef } from "react";
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  wrap,
} from "motion/react";

const ITEMS = [
  "DETERMINISTIC RULES FIRST",
  "ZERO HALLUCINATED THRESHOLDS",
  "L1/L2 CANONICAL CACHE",
  "SPRING BOOT 4 RUNTIME",
  "SUPABASE PGVECTOR",
  "FINOPS OBSERVABILITY",
  "HUMAN-IN-THE-LOOP GATE",
];

/** A band that drifts on its own and accelerates / reverses with scroll velocity. */
function Band({ baseVelocity, accent }: { baseVelocity: number; accent?: boolean }) {
  const x = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const factor = useTransform(velocity, [-2000, 0, 2000], [-5, 0, 5], { clamp: false });
  const direction = useRef(1);
  const pos = useTransform(x, (v) => `${wrap(-50, 0, v)}%`);

  useAnimationFrame((_, delta) => {
    let move = direction.current * baseVelocity * (delta / 1000);
    const f = factor.get();
    if (f < 0) direction.current = -1;
    else if (f > 0) direction.current = 1;
    move += direction.current * move * f;
    x.set(x.get() + move);
  });

  const row = (
    <div className="flex shrink-0 items-center">
      {ITEMS.map((item) => (
        <span key={item} className="flex items-center whitespace-nowrap px-6 font-mono text-[12px] tracking-[0.2em]">
          {item}
          <span className={accent ? "ml-12 text-carbon" : "ml-12 text-signal-ink"}>✦</span>
        </span>
      ))}
    </div>
  );

  return (
    <div className={accent ? "flex overflow-hidden bg-signal py-3.5 text-carbon" : "flex overflow-hidden border-y border-line bg-panel py-3.5 text-ink-dim"}>
      <motion.div className="flex" style={{ x: pos }}>
        {row}
        {row}
      </motion.div>
    </div>
  );
}

export function VelocityMarquee() {
  return (
    <div aria-hidden className="relative z-10 -my-2 select-none">
      <div className="-rotate-[1.6deg]"><Band baseVelocity={-2.2} accent /></div>
      <div className="rotate-[0.8deg]"><Band baseVelocity={1.8} /></div>
    </div>
  );
}
