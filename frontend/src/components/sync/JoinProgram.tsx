"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { collections } from "@/lib/collections";
import { useT } from "@/lib/i18n";
import { acceptInvite, inviteInfo } from "@/lib/sync";
import { supabaseConfigured } from "@/lib/supabase";

type Info = Awaited<ReturnType<typeof inviteInfo>>;

/** Opened from an invite link (/?join=<token>): shows who invites to what, then joins. */
export function JoinProgram() {
  const { t } = useT();
  const { ready, session } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<Info | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  useEffect(() => {
    const tok = new URLSearchParams(location.search).get("join");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
    if (tok && supabaseConfigured) setToken(tok);
  }, []);
  useEffect(() => {
    if (!token) return;
    void inviteInfo(token).then(setInfo).catch(() => setInfo(null));
  }, [token]);

  const close = () => {
    setToken(null);
    const url = new URL(location.href);
    url.searchParams.delete("join");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  };
  const join = async () => {
    if (!token || !info) return;
    setBusy(true);
    try {
      const pid = await acceptInvite(token);
      collections.switchSpace(pid);
      setDone(t("sy.joined", { p: info.program_name }));
      window.setTimeout(() => { close(); document.getElementById("recent")?.scrollIntoView({ behavior: "smooth" }); }, 1400);
    } catch {
      setInfo((i) => (i ? { ...i, expired: true } : i));
    } finally { setBusy(false); }
  };

  const open = !!token && ready && info !== undefined;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[70] flex items-end justify-center bg-carbon/55 backdrop-blur-sm md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div role="dialog" aria-modal aria-label={t("sy.joinTitle")} initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }} className="w-full max-w-md rounded-t-[1.6rem] border border-line bg-panel p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:rounded-[1.6rem]">
            <span className="flex size-12 items-center justify-center rounded-2xl" style={{ background: `${info?.color ?? "#a0f110"}33` }}>
              <Users className="size-6" style={{ color: info?.color ?? "#a0f110" }} />
            </span>
            <h3 className="mt-4 font-display text-2xl font-bold tracking-[-0.03em] text-ink">{t("sy.joinTitle")}</h3>
            {done ? (
              <p className="mt-2 text-[15px] text-pass">{done}</p>
            ) : !info || info.expired ? (
              <p className="mt-2 text-[14px] leading-relaxed text-ink-dim">{t("sy.joinExpired")}</p>
            ) : (
              <p className="mt-2 text-[14px] leading-relaxed text-ink-dim">{t("sy.joinBody", { who: info.inviter, p: info.program_name, n: info.members })}</p>
            )}
            <div className="mt-6 flex gap-2">
              <button onClick={close} className="btn-ghost !h-12 flex-1 !rounded-2xl">{t("sy.later")}</button>
              {info && !info.expired && !done && (session ? (
                <button onClick={join} disabled={busy} className="btn-signal !h-12 flex-1 !rounded-2xl">{busy && <Loader2 className="size-4 animate-spin" />} {t("sy.join")}</button>
              ) : (
                <a href={`/login?next=${encodeURIComponent(`/?join=${token}`)}`} className="btn-signal !h-12 flex-1 !rounded-2xl">{t("sy.joinSignIn")}</a>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
