"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowDown, ScanBarcode } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { LabelStreams } from "@/components/fx/LabelStreams";
import { CountUp } from "@/components/motion/CountUp";
import { Magnetic } from "@/components/motion/Magnetic";
import { MaskedReveal } from "@/components/motion/MaskedReveal";
import { useT } from "@/lib/i18n";

/** Asks the scanner section to open the camera (it owns the scanner state). */
export const openScanner = () => {
  document.getElementById("scanner")?.scrollIntoView({ behavior: "smooth" });
  window.dispatchEvent(new CustomEvent("ll:scan"));
};

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { t, lang } = useT();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const textY = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const textOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const fieldY = useTransform(scrollYProgress, [0, 1], [0, -80]);
  const lensScale = useTransform(scrollYProgress, [0, 1], [1, 1.35]);

  // Phones: the lens sits exactly halfway between the header and the first line of text,
  // whatever the screen height or language. Streams converge on the same point.
  const eyebrow = useRef<HTMLSpanElement>(null);
  const [lensY, setLensY] = useState<number | null>(null);
  useEffect(() => {
    const place = () => {
      const sec = ref.current;
      const eb = eyebrow.current;
      if (!sec || !eb || window.matchMedia("(min-width: 768px)").matches) { setLensY(null); return; }
      const top = sec.getBoundingClientRect().top;
      const headerBottom = (document.querySelector("header")?.getBoundingClientRect().bottom ?? 64) - top;
      const textTop = eb.getBoundingClientRect().top - top;
      const y = (Math.max(0, headerBottom) + textTop) / 2 / sec.offsetHeight;
      setLensY((old) => (old !== null && Math.abs(old - y) < 0.004 ? old : y));
    };
    place();
    const id = window.setTimeout(place, 400); // after fonts settle
    window.addEventListener("resize", place);
    return () => { clearTimeout(id); window.removeEventListener("resize", place); };
  }, [lang]);
  const focus = useMemo(() => (lensY === null ? undefined : { x: 0.72, y: 0.46, mx: 0.5, my: lensY }), [lensY]);

  const stats = [
    { value: 4, suffix: "M+", label: t("hero.stat1") },
    { value: 11, label: t("hero.stat2") },
    { value: 1, prefix: "~", suffix: " s", label: t("hero.stat3") },
    { value: 0, prefix: "€", label: t("hero.stat4") },
  ];

  return (
    <section ref={ref} id="top" className="relative flex min-h-[100svh] flex-col overflow-hidden">
      <div aria-hidden className="grid-lines absolute inset-0" />
      <div aria-hidden className="orb orb-signal left-[45%] top-[6%] h-[720px] w-[720px]" />
      <div aria-hidden className="orb orb-soft -left-40 top-[40%] h-[600px] w-[600px]" />

      <motion.div aria-hidden style={{ y: fieldY }} className="absolute inset-0">
        <LabelStreams className="h-full w-full opacity-60 md:opacity-100" focus={focus} />
      </motion.div>

      {/* the lens: every stream converges here. On phones it sits above the headline, never on it. */}
      <motion.div
        aria-hidden
        style={{ scale: lensScale, "--lens-y": lensY === null ? "19%" : `${(lensY * 100).toFixed(2)}%` } as unknown as CSSProperties}
        className="pointer-events-none absolute left-1/2 top-[var(--lens-y)] -translate-x-1/2 -translate-y-1/2 md:left-[72%] md:top-[46%]"
      >
        <div className="absolute inset-0 -m-8 rounded-full bg-[radial-gradient(circle,rgb(160_241_16/0.16),transparent_70%)] blur-xl md:-m-10 md:bg-[radial-gradient(circle,rgb(160_241_16/0.2),transparent_70%)]" />
        {/* phones: smaller and softer so it never competes with the headline */}
        <div className="relative rounded-xl border border-line bg-canvas/50 p-2.5 opacity-75 backdrop-blur-md md:rounded-2xl md:bg-canvas/70 md:p-5 md:opacity-100">
          <LogoMark draw size={40} className="text-ink md:size-[84px] lg:size-[104px]" />
        </div>
      </motion.div>

      <div aria-hidden className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-canvas" />

      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 items-end px-5 pb-12 pt-[32svh] md:items-center md:px-8 md:pb-16 md:pt-28"
      >
        <div key={lang} className="intro max-w-3xl">
          <span ref={eyebrow} className="eyebrow">{t("hero.eyebrow")}</span>

          <h1 className="mt-6 font-display text-[clamp(2.5rem,6.2vw,5.5rem)] font-bold leading-[0.95] tracking-[-0.045em] md:mt-8">
            <MaskedReveal
              delay={0.2}
              lines={[
                <span key="a" className="text-gradient">{t("hero.line1")}</span>,
                <span key="b" className="text-ink/45">
                  {t("hero.line2a")}<span className="text-shimmer">{t("hero.line2b")}</span>
                </span>,
              ]}
            />
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-dim md:mt-8 md:text-lg">
            {t("hero.body1")}<span className="text-ink">{t("hero.body2")}</span>{t("hero.body3")}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3 md:mt-10">
            <Magnetic>
              <button type="button" onClick={openScanner} className="btn-signal">
                <ScanBarcode className="size-4" /> {t("hero.cta")}
              </button>
            </Magnetic>
            <Magnetic strength={0.2}>
              <a href="#how" className="btn-ghost">{t("hero.how")}</a>
            </Magnetic>
          </div>
        </div>
      </motion.div>

      <div className="relative z-10 border-t border-line bg-canvas/50 backdrop-blur-sm">
        <div className="mx-auto grid max-w-7xl grid-cols-2 px-5 md:grid-cols-4 md:px-8">
          {stats.map((s, i) => (
            <div key={i} data-reveal style={{ "--d": `${i * 90}ms` } as React.CSSProperties} className="border-line py-6 pr-4 md:border-r md:pl-6 md:first:pl-0 md:last:border-r-0">
              <CountUp value={s.value} prefix={s.prefix} suffix={s.suffix} className="font-display text-3xl font-bold tracking-[-0.04em] text-ink num md:text-4xl" />
              <div className="mt-2 text-[12px] leading-snug text-ink-faint">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      <a
        href="#scanner"
        aria-label={t("hero.scrollDown")}
        className="absolute bottom-32 right-8 z-10 hidden size-12 items-center justify-center rounded-full border border-line text-ink-dim transition-colors hover:border-signal hover:text-signal-ink lg:flex"
      >
        <ArrowDown className="size-4 animate-bounce" />
      </a>
    </section>
  );
}
