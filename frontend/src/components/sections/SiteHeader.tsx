"use client";

import Link from "next/link";
import { useState } from "react";
import clsx from "clsx";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { Wordmark } from "@/components/brand/LogoMark";
import { LangToggle } from "@/components/fx/LangToggle";
import { ThemeToggle } from "@/components/fx/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { AlertsBell } from "@/components/alerts/AlertsBell";
import { useT } from "@/lib/i18n";
import { apiConfigured } from "@/lib/api";

const NAV = [
  ["01", "nav.scanner", "/#scanner"],
  ["02", "nav.verdict", "/#verdict"],
  ["03", "nav.how", "/#how"],
  ["04", "nav.hood", "/#telemetry"],
  ["05", "nav.report", "/report"],
] as const;

/** Glass header that hides while scrolling down and returns on scroll up. */
export function SiteHeader() {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { t } = useT();

  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    setScrolled(y > 24);
    setHidden(y > prev && y > 320);
  });

  return (
    <motion.header
      animate={{ y: hidden ? "-110%" : "0%" }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-x-0 top-0 z-50 px-3 pt-3 md:px-5 print:hidden"
    >
      <div
        className={clsx(
          "mx-auto flex h-14 max-w-7xl items-center justify-between rounded-full border px-4 transition-all duration-500 md:px-6",
          scrolled ? "border-line bg-[var(--glass)] shadow-[0_10px_40px_-20px_rgb(0_0_0/0.25)] backdrop-blur-xl" : "border-transparent",
        )}
      >
        <Link href="/#top" aria-label="LabelLens home"><Wordmark compact /></Link>
        <nav className="hidden items-center gap-1 md:flex">
          {NAV.map(([n, label, href]) => (
            <Link key={href} href={href} className="group relative rounded-full px-4 py-2 font-mono text-[12px] tracking-[0.06em] text-ink-dim transition hover:text-ink">
              <span className="text-signal-ink">{n}</span> {t(label)}
              <span className="absolute inset-x-4 bottom-1 h-px origin-left scale-x-0 bg-signal transition-transform duration-500 group-hover:scale-x-100" />
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 md:gap-3">
          <span className="hidden items-center gap-2 font-mono text-[11px] tracking-[0.1em] text-ink-dim lg:flex">
            <span className="size-1.5 rounded-full bg-pass pulse-dot" />
            {apiConfigured ? t("nav.live") : t("nav.free")}
          </span>
          <LangToggle />
          <ThemeToggle />
          <AlertsBell />
          <AccountMenu />
        </div>
      </div>
    </motion.header>
  );
}
