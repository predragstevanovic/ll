"use client";

import { ListChecks, Repeat2, ScanBarcode, SlidersHorizontal } from "lucide-react";
import { useT, type Key } from "@/lib/i18n";
import { SectionHeader } from "./SectionHeader";

const STEPS: { n: string; icon: typeof ScanBarcode; k: "1" | "2" | "3" | "4" }[] = [
  { n: "01", icon: ScanBarcode, k: "1" },
  { n: "02", icon: SlidersHorizontal, k: "2" },
  { n: "03", icon: ListChecks, k: "3" },
  { n: "04", icon: Repeat2, k: "4" },
];

/** Consumer-facing "how it works": scan → your rules → verdict → better swap. */
export function HarnessPhases() {
  const { t } = useT();
  return (
    <section id="how" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
      <SectionHeader index="03" label={t("s4.label")} title={t("s4.title")}>
        {t("s4.body")}
      </SectionHeader>

      <div data-reveal className="relative">
        <div aria-hidden className="absolute left-0 right-0 top-[22px] hidden h-px bg-line xl:block">
          <div className="process-line h-full bg-signal" />
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.n} data-reveal style={{ "--d": `${i * 120}ms` } as React.CSSProperties}>
                <div className="relative mb-6 hidden xl:block">
                  <span className="pulse-dot relative z-10 block size-[11px] translate-y-[17px] rounded-full border-2 border-canvas bg-signal" style={{ animationDelay: `${i * 0.6}s` }} />
                </div>
                <article className="spot spot-lift h-full p-7">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[44px] font-medium leading-none text-signal-ink num">{p.n}</span>
                    <span className="flex size-11 items-center justify-center rounded-full border border-line text-ink"><Icon className="size-5" /></span>
                  </div>
                  <h3 className="mt-8 font-display text-xl font-bold tracking-[-0.02em] text-ink">{t(`how.${p.k}.t` as Key)}</h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-ink-dim">{t(`how.${p.k}.b` as Key)}</p>
                  <p className="mt-6 border-t border-line pt-4 font-mono text-[11px] text-ink-faint">{t(`how.${p.k}.m` as Key)}</p>
                </article>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
