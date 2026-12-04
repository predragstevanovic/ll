"use client";

import { useEffect, useRef } from "react";
import { animate, useInView } from "motion/react";

/** Counts up to a number when scrolled into view; keeps prefix/suffix (e.g. "<15ms"). */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "", className }: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });

  useEffect(() => {
    if (!inView || !ref.current) return;
    const el = ref.current;
    const controls = animate(0, value, {
      duration: 1.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => { el.textContent = `${prefix}${v.toFixed(decimals)}${suffix}`; },
    });
    return () => controls.stop();
  }, [inView, value, decimals, prefix, suffix]);

  return <span ref={ref} className={className}>{`${prefix}${(0).toFixed(decimals)}${suffix}`}</span>;
}
