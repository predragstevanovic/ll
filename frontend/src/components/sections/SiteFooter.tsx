"use client";

import { Wordmark } from "@/components/brand/LogoMark";
import { useT } from "@/lib/i18n";

export function SiteFooter() {
  const { t } = useT();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between md:px-8">
        <Wordmark />
        <p className="max-w-md text-[13px] leading-relaxed text-ink-faint">{t("f.disclaimer")}</p>
        <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer" className="font-mono text-[11px] tracking-[0.06em] text-ink-faint transition hover:text-ink">
          {t("f.data")}
        </a>
      </div>
    </footer>
  );
}
