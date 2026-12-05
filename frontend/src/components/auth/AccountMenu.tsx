"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, Stethoscope, FileText, LogIn, LogOut, Settings2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

/** Header account control: sign-in link, or avatar with role and a small menu. */
export function AccountMenu() {
  const { t } = useT();
  const { ready, session, account, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  if (!supabaseConfigured || !ready) return null;
  if (!session) {
    return (
      <a href="/login" className="flex h-9 items-center gap-1.5 rounded-full bg-signal px-3.5 text-[13px] font-medium text-carbon shadow-[0_8px_24px_-10px_rgb(110_170_0/0.7)] transition hover:brightness-105">
        <LogIn className="size-4" /> {t("auth.signIn")}
      </a>
    );
  }
  const name = account?.display_name || session.user.email || "";
  const role = account?.role ?? "user";

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex h-9 items-center gap-2 rounded-full border border-line pl-1 pr-3 transition hover:border-line-strong">
        <span className="flex size-7 items-center justify-center rounded-full bg-signal font-display text-[13px] font-bold text-carbon">{name[0]?.toUpperCase()}</span>
        <span className="hidden font-mono text-[10px] tracking-[0.1em] text-ink-dim sm:inline">{t(`role.${role}`).toUpperCase()}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            className="absolute right-0 top-11 w-60 origin-top-right rounded-2xl border border-line bg-panel p-2 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.4)]"
          >
            <div className="px-3 py-2">
              <div className="truncate text-[14px] text-ink">{name}</div>
              <div className="truncate text-[12px] text-ink-faint">{session.user.email} · {t(`role.${role}`)}</div>
            </div>
            <div className="my-1 h-px bg-line" />
            {(role === "coach" || role === "admin") && <a role="menuitem" href="/coach" className={ITEM}><Stethoscope className="size-4" /> {t("nav.coach")}</a>}
            <a role="menuitem" href="/week" className={ITEM}><CalendarDays className="size-4" /> {t("nav.week")}</a>
            <a role="menuitem" href="/reports" className={ITEM}><FileText className="size-4" /> {t("nav.reports")}</a>
            {(role === "admin" || role === "analyst") && <a role="menuitem" href="/admin" className={ITEM}><Settings2 className="size-4" /> {t("nav.admin")}</a>}
            <button role="menuitem" onClick={() => { setOpen(false); void signOut(); }} className={ITEM}><LogOut className="size-4" /> {t("auth.signOut")}</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const ITEM = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] text-ink-dim transition hover:bg-panel-2 hover:text-ink";
