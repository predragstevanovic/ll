"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, Stethoscope } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { acceptCoach, coachInviteInfo } from "@/lib/coach";
import { useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

/** Opened from a nutritionist's link (/?coach=<token>): explicit consent before anything is shared. */
export function CoachJoin() {
  const { t } = useT();
  const { ready, session } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<{ coach: string; expired: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const tok = new URLSearchParams(location.search).get("coach");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
    if (tok && supabaseConfigured) setToken(tok);
  }, []);
  useEffect(() => { if (token) void coachInviteInfo(token).then(setInfo).catch(() => setInfo(null)); }, [token]);

  const close = () => {
    setToken(null);
    const url = new URL(location.href);
    url.searchParams.delete("coach");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  };
  const accept = async () => {
    if (!token) return;
    setBusy(true);
    try { await acceptCoach(token); setDone(true); window.setTimeout(close, 1800); }
    catch { setInfo((i) => (i ? { ...i, expired: true } : i)); }
    setBusy(false);
  };

  const open = !!token && ready && info !== undefined;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-carbon/55 backdrop-blur-sm md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div role="dialog" aria-modal aria-label={t("cj.title")} initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }} className="w-full max-w-md rounded-t-[1.6rem] border border-line bg-panel p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:rounded-[1.6rem]">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-signal/20"><Stethoscope className="size-6 text-signal-ink" /></span>
            <h3 className="mt-4 font-display text-2xl font-bold tracking-[-0.03em] text-ink">{t("cj.title")}</h3>
            {done ? <p className="mt-2 text-[15px] text-pass">{t("cj.done", { x: info?.coach ?? "" })}</p>
              : !info || info.expired ? <p className="mt-2 text-[14px] text-ink-dim">{t("sy.joinExpired")}</p>
              : (
                <>
                  <p className="mt-2 text-[14px] leading-relaxed text-ink-dim">{t("cj.body", { x: info.coach })}</p>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-ink-dim">
                    <li>{t("cj.sees")}</li><li>{t("cj.notSees")}</li><li>{t("cj.revoke")}</li>
                  </ul>
                </>
              )}
            <div className="mt-6 flex gap-2">
              <button onClick={close} className="btn-ghost !h-12 flex-1 !rounded-2xl">{t("sy.later")}</button>
              {info && !info.expired && !done && (session ? (
                <button onClick={accept} disabled={busy} className="btn-signal !h-12 flex-1 !rounded-2xl">{busy && <Loader2 className="size-4 animate-spin" />} {t("cj.accept")}</button>
              ) : (
                <a href={`/login?next=${encodeURIComponent(`/?coach=${token}`)}`} className="btn-signal !h-12 flex-1 !rounded-2xl">{t("sy.joinSignIn")}</a>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
