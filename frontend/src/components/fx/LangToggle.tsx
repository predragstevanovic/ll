"use client";

import { useEffect } from "react";
import clsx from "clsx";
import { setLang, useT } from "@/lib/i18n";

/** EN / SR switch, same sliding-knob language as the theme switch. Remembered on the device. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, t } = useT();
  const sr = lang === "sr";

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={sr}
      aria-label={t("lang.switch")}
      onClick={() => {
        const root = document.documentElement;
        root.classList.add("theme-fade");
        setLang(sr ? "en" : "sr");
        window.setTimeout(() => root.classList.remove("theme-fade"), 500);
      }}
      className={clsx(
        "relative flex h-9 w-[4.25rem] shrink-0 items-center rounded-full border border-line bg-ink/[0.04] p-1 font-mono text-[10px] font-semibold tracking-[0.06em] transition-colors hover:border-line-strong",
        className,
      )}
    >
      <span
        aria-hidden
        className={clsx(
          "absolute top-1 flex h-7 w-8 items-center justify-center rounded-full bg-signal text-carbon shadow-[0_4px_14px_-4px_rgba(110,170,0,0.65)] transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
          sr ? "translate-x-[1.85rem]" : "translate-x-0",
        )}
      >
        {sr ? "SR" : "EN"}
      </span>
      <span aria-hidden className="w-8 text-center text-ink/35">EN</span>
      <span aria-hidden className="ml-auto w-8 text-center text-ink/35">SR</span>
    </button>
  );
}
