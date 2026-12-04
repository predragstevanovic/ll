"use client";

import { motion, useScroll, useSpring } from "motion/react";

export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden data-scroll-progress style={{ scaleX }} className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-signal" />;
}
