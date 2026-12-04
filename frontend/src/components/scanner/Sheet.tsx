"use client";

import { useEffect } from "react";
import { useT } from "@/lib/i18n";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

/** Bottom sheet on phones, centred dialog on desktop. Esc and backdrop close it. */
export function Sheet({ open, onClose, title, eyebrow, children, wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-canvas/80 backdrop-blur-sm md:items-center md:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => e.stopPropagation()}
            className={`max-h-[92svh] w-full overflow-y-auto rounded-t-[1.5rem] border border-line bg-panel p-6 shadow-2xl md:rounded-[1.5rem] ${wide ? "max-w-xl" : "max-w-md"}`}
            initial={{ y: 48 }}
            animate={{ y: 0 }}
            exit={{ y: 48 }}
            transition={{ ease: [0.16, 1, 0.3, 1], duration: 0.5 }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">{eyebrow}</div>
                <h3 className="mt-2 font-display text-2xl font-bold tracking-[-0.03em] text-ink">{title}</h3>
              </div>
              <button onClick={onClose} aria-label={t("close")} className="rounded-full border border-line p-2 text-ink-dim transition hover:border-line-strong hover:text-ink">
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
