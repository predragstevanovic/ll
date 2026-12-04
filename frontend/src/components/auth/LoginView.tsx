"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { LabelStreams, type StreamFocus } from "@/components/fx/LabelStreams";
import { LangToggle } from "@/components/fx/LangToggle";
import { ThemeToggle } from "@/components/fx/ThemeToggle";
import { AuthError, useAuth } from "@/lib/auth";
import { hasKey, useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

/** Streams converge on the lens right above the form, on every screen size. */
const FOCUS: StreamFocus = { x: 0.5, y: 0.25, mx: 0.5, my: 0.17 };
const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Minimal sign-in: the label streams fill the screen and flow into the lens;
 * the form is a small glass card underneath. Nothing else competes with them.
 */
export function LoginView() {
  const { t } = useT();
  const router = useRouter();
  const { session, account, signIn, signUp, ready } = useAuth();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [next, setNext] = useState("/");

  useEffect(() => {
    const n = new URLSearchParams(location.search).get("next");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the URL
    if (n && n.startsWith("/") && !n.startsWith("//")) setNext(n);
  }, []);

  useEffect(() => {
    if (ready && session && account) router.replace(next);
  }, [ready, session, account, next, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "in") await signIn(email, password);
      else await signUp(name, email, password);
    } catch (err) {
      const key = `auth.err.${err instanceof AuthError ? err.code : "AUTH_FAILED"}`;
      setError(hasKey(key) ? t(key) : t("auth.err.AUTH_FAILED"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => { setMode((m) => (m === "in" ? "up" : "in")); setError(""); };

  return (
    <div className="relative min-h-svh overflow-hidden">
      {/* the dynamics, front and centre */}
      <div aria-hidden className="absolute inset-0">
        <LabelStreams focus={FOCUS} className="h-full w-full" />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_68%,var(--canvas)_10%,transparent_75%)]" />

      {/* the lens */}
      <motion.div
        aria-hidden
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.2, ease: EASE }}
        className="pointer-events-none absolute left-1/2 top-[17%] -translate-x-1/2 -translate-y-1/2 md:top-[25%]"
      >
        <motion.div
          className="absolute inset-0 -m-12 rounded-full bg-[radial-gradient(circle,rgb(160_241_16/0.28),transparent_70%)] blur-xl"
          animate={{ scale: [1, 1.18, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="relative rounded-2xl border border-line bg-canvas/70 p-4 backdrop-blur-md">
          <LogoMark draw size={64} className="text-ink md:size-[76px]" />
        </div>
      </motion.div>

      {/* corners */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4 md:px-6 md:pt-5">
        <Link href="/" aria-label={t("auth.back")} className="flex size-10 items-center justify-center rounded-full border border-line bg-[var(--glass)] text-ink-dim backdrop-blur-md transition hover:text-ink">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="flex items-center gap-2"><LangToggle /><ThemeToggle /></div>
      </div>

      {/* the form */}
      <main className="relative z-10 flex min-h-svh items-end justify-center px-5 pb-10 pt-[30svh] md:items-center md:pb-0 md:pt-[38svh]">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35, duration: 0.9, ease: EASE }}
          className="w-full max-w-[22rem]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="mb-5 text-center font-display text-[28px] font-bold tracking-[-0.035em] text-ink"
            >
              {t(mode === "in" ? "auth.welcome" : "auth.create")}
            </motion.h1>
          </AnimatePresence>

          {!supabaseConfigured ? (
            <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-center text-[14px] text-ink">{t("auth.notConfigured")}</p>
          ) : (
            <form onSubmit={submit} className="space-y-2.5 rounded-[1.6rem] border border-line bg-[var(--glass)] p-2.5 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)] backdrop-blur-2xl">
              <AnimatePresence initial={false}>
                {mode === "up" && (
                  <motion.div key="name" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                    <input aria-label={t("auth.name")} value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="name" placeholder={t("auth.name")} className={INPUT} />
                  </motion.div>
                )}
              </AnimatePresence>
              <input aria-label={t("auth.email")} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={t("auth.emailPh")} className={INPUT} />
              <div className="relative">
                <input
                  aria-label={t("auth.password")}
                  type={show ? "text" : "password"}
                  required
                  minLength={mode === "up" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "in" ? "current-password" : "new-password"}
                  placeholder={mode === "up" ? t("auth.pwNew") : t("auth.password")}
                  className={`${INPUT} pr-12`}
                />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={t(show ? "auth.hide" : "auth.show")} className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-faint transition hover:text-ink">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
              <AnimatePresence>
                {error && (
                  <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="px-3 text-center text-[13px] text-fail">
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <button type="submit" disabled={busy} className="btn-signal !h-12 w-full !rounded-2xl">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                {t(mode === "in" ? "auth.signIn" : "auth.signUp")}
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-[13px] text-ink-dim">
            {t(mode === "in" ? "auth.noAccount" : "auth.haveAccount")}{" "}
            <button type="button" onClick={toggle} className="font-medium text-ink underline-offset-4 hover:underline">
              {t(mode === "in" ? "auth.signUp" : "auth.signIn")}
            </button>
          </p>
          {mode === "up" && <p className="mt-2 text-center text-[12px] text-ink-faint">{t("auth.roleNote")}</p>}
          <p className="mt-3 text-center">
            <Link href="/" className="text-[12px] text-ink-faint underline-offset-4 hover:text-ink hover:underline">{t("auth.guest")}</Link>
          </p>
        </motion.div>
      </main>
    </div>
  );
}

const INPUT = "h-12 w-full rounded-2xl border border-transparent bg-canvas/80 px-4 text-[15px] text-ink placeholder:text-ink-faint transition focus:border-signal focus:bg-canvas focus:outline-none focus:ring-4 focus:ring-signal/15";
