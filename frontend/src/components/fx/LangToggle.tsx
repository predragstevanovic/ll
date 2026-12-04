"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Globe } from "lucide-react";
import clsx from "clsx";
import { LANGS, setLang, useT, type Lang } from "@/lib/i18n";

/** Language picker: a compact pill that opens a list of the six UI languages. Remembered on the device. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const pick = (code: Lang) => {
    setOpen(false);
    if (code === lang) return;
    const root = document.documentElement;
    root.classList.add("theme-fade");
    setLang(code);
    window.setTimeout(() => root.classList.remove("theme-fade"), 500);
  };

  return (
    <div ref={ref} className={clsx("relative shrink-0", className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("lang.switch")}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-ink/[0.04] pl-2.5 pr-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-ink transition-colors hover:border-line-strong"
      >
        <Globe className="size-4 text-ink-faint" />
        {lang.toUpperCase()}
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label={t("lang.switch")}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-11 z-50 w-48 origin-top-right rounded-2xl border border-line bg-panel p-1.5 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.45)]"
          >
            {LANGS.map((l) => (
              <li key={l.code}>
                <button
                  type="button"
                  role="option"
                  aria-selected={l.code === lang}
                  lang={l.code}
                  onClick={() => pick(l.code)}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] text-ink transition",
                    l.code === lang ? "bg-signal/12" : "hover:bg-panel-2",
                  )}
                >
                  <span className="w-6 font-mono text-[11px] font-semibold text-ink-faint">{l.code.toUpperCase()}</span>
                  {l.label}
                  {l.code === lang && <Check className="ml-auto size-4 text-signal-ink" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
