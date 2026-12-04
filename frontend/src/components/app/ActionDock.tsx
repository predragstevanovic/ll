"use client";

import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { FileText, LogIn, ScanBarcode } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";
import { useT } from "@/lib/i18n";
import { useReport } from "@/lib/report";

/**
 * Always-reachable actions: the barcode camera and the report being built.
 * Bottom-centre on phones (thumb zone), bottom-right on desktop.
 */
export function ActionDock() {
  const { t } = useT();
  const path = usePathname();
  const router = useRouter();
  const { items } = useReport();
  const { ready, session } = useAuth();
  if (path.startsWith("/login")) return null;

  const scan = () => {
    if (path === "/") window.dispatchEvent(new CustomEvent("ll:scan"));
    else router.push("/?scan=1");
  };

  return (
    <motion.div
      initial={{ y: 120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.6, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:inset-x-auto md:right-6 md:pb-6 print:hidden"
    >
      <div className="flex items-center gap-1.5 rounded-full border border-line bg-[var(--glass)] p-1.5 shadow-[0_18px_50px_-18px_rgb(0_0_0/0.45)] backdrop-blur-xl">
        <button onClick={scan} className="btn-signal h-12 px-6 text-[15px]" aria-label={t("dock.scan")}>
          <ScanBarcode className="size-5" /> {t("dock.scan")}
        </button>
        <a href="/report" className="relative flex h-12 items-center gap-2 rounded-full px-4 text-[14px] text-ink transition hover:bg-panel-2" aria-label={t("dock.report", { n: items.length })}>
          <FileText className="size-5" />
          <span className="hidden sm:inline">{t("dock.reportShort")}</span>
          <AnimatePresence>
            {items.length > 0 && (
              <motion.span
                key={items.length}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-ink px-1.5 font-mono text-[11px] leading-5 text-canvas num"
              >
                {items.length}
              </motion.span>
            )}
          </AnimatePresence>
        </a>
        {supabaseConfigured && ready && !session && (
          <a href="/login" className="flex h-12 items-center gap-2 rounded-full px-4 text-[14px] text-ink transition hover:bg-panel-2" aria-label={t("auth.signIn")}>
            <LogIn className="size-5" />
            <span className="hidden sm:inline">{t("auth.signIn")}</span>
          </a>
        )}
      </div>
    </motion.div>
  );
}
