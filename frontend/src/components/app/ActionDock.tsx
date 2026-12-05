"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bot, CalendarDays, FileText, ListChecks, LogIn, Plus, Printer, ReceiptText, ScanBarcode } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase";
import { useT } from "@/lib/i18n";
import { useReport } from "@/lib/report";

/**
 * One round button, bottom-right, always reachable. Tap it and the actions
 * fan out above: scan a barcode, open or print the report, sign in.
 */
export function ActionDock() {
  const { t } = useT();
  const path = usePathname();
  const router = useRouter();
  const { items } = useReport();
  const { ready, session } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  // After signing in: start the landing page from its very top.
  useEffect(() => {
    if (path.startsWith("/login") || !sessionStorage.getItem("ll-to-top")) return;
    sessionStorage.removeItem("ll-to-top");
    const root = document.documentElement;
    const prev = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    const top = () => window.scrollTo(0, 0);
    top();
    const ids = [60, 250, 600].map((ms) => window.setTimeout(top, ms));
    const restore = window.setTimeout(() => { root.style.scrollBehavior = prev; }, 700);
    return () => { ids.forEach(clearTimeout); clearTimeout(restore); };
  }, [path]);

  if (path.startsWith("/login")) return null;

  const go = (fn: () => void) => () => { setOpen(false); fn(); };
  const scan = () => {
    if (path === "/") window.dispatchEvent(new CustomEvent("ll:scan"));
    else router.push("/?scan=1");
  };
  /** Sheets that live on the home page: open them there, or go home and open. */
  const sheet = (name: string) => () => {
    if (path === "/") window.dispatchEvent(new CustomEvent(`ll:${name}`, { detail: null }));
    else router.push(`/?${name}=1`);
  };
  const print = () => {
    if (path === "/report") window.print();
    else router.push("/report");
  };

  const actions = [
    { key: "scan", icon: ScanBarcode, label: t("dock.scan"), run: scan, primary: true },
    ...(supabaseConfigured ? [{ key: "assistant", icon: Bot, label: t("dock.assistant"), run: sheet("assistant") }] : []),
    { key: "list", icon: ListChecks, label: t("dock.list"), run: sheet("list") },
    { key: "receipt", icon: ReceiptText, label: t("dock.receipt"), run: sheet("receipt") },
    { key: "week", icon: CalendarDays, label: t("dock.week"), run: () => router.push("/week") },
    { key: "report", icon: FileText, label: items.length ? t("dock.report", { n: items.length }) : t("dock.reportShort"), run: () => router.push("/report") },
    ...(items.length ? [{ key: "print", icon: Printer, label: t("dock.print"), run: print }] : []),
    ...(supabaseConfigured && ready && !session ? [{ key: "login", icon: LogIn, label: t("auth.signIn"), run: () => router.push("/login") }] : []),
  ];

  return (
    <div ref={ref} className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 flex flex-col items-end gap-3 md:bottom-7 md:right-7 print:hidden">
      <AnimatePresence>
        {open && (
          <motion.ul
            initial="closed"
            animate="open"
            exit="closed"
            variants={{ open: { transition: { staggerChildren: 0.05, staggerDirection: -1 } }, closed: { transition: { staggerChildren: 0.03 } } }}
            className="flex flex-col items-end gap-2.5"
            role="menu"
          >
            {actions.map(({ key, icon: Icon, label, run, primary }) => (
              <motion.li
                key={key}
                variants={{ open: { opacity: 1, y: 0, scale: 1 }, closed: { opacity: 0, y: 16, scale: 0.9 } }}
                transition={{ type: "spring", stiffness: 520, damping: 32 }}
              >
                <button
                  role="menuitem"
                  onClick={go(run)}
                  className={
                    primary
                      ? "flex h-12 items-center gap-2.5 rounded-full bg-signal pl-4 pr-5 text-[15px] font-medium text-carbon shadow-[0_14px_40px_-12px_rgb(110_170_0/0.8)]"
                      : "flex h-12 items-center gap-2.5 rounded-full border border-line bg-[var(--glass)] pl-4 pr-5 text-[15px] text-ink shadow-[0_14px_40px_-16px_rgb(0_0_0/0.45)] backdrop-blur-xl transition hover:border-line-strong"
                  }
                >
                  <Icon className="size-5" /> {label}
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={open ? t("dock.close") : t("dock.open")}
        className="relative flex size-16 items-center justify-center rounded-full bg-signal text-carbon shadow-[0_18px_50px_-12px_rgb(110_170_0/0.85)] transition hover:brightness-105 active:scale-95"
      >
        {!open && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-signal/40 [animation-duration:2.6s]" />}
        <motion.span animate={{ rotate: open ? 135 : 0 }} transition={{ type: "spring", stiffness: 420, damping: 26 }} className="relative">
          {open ? <Plus className="size-7" /> : <ScanBarcode className="size-7" />}
        </motion.span>
        <AnimatePresence>
          {items.length > 0 && !open && (
            <motion.span
              key={items.length}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              className="absolute -right-0.5 -top-0.5 flex min-w-6 items-center justify-center rounded-full border-2 border-canvas bg-ink px-1.5 font-mono text-[11px] leading-5 text-canvas num"
            >
              {items.length}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
    </div>
  );
}
