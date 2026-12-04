"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, ShieldCheck, LineChart, UserRound } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { LangToggle } from "@/components/fx/LangToggle";
import { ThemeToggle } from "@/components/fx/ThemeToggle";
import { AuthError, useAuth } from "@/lib/auth";
import { hasKey, useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

const ROLES = [
  { id: "admin", icon: ShieldCheck },
  { id: "analyst", icon: LineChart },
  { id: "user", icon: UserRound },
] as const;

const CHIPS = [
  { s: "PASS", label: "Kefir 1,5%", x: "10%", y: "13%", d: 0 },
  { s: "FAIL", label: "Čokoladni namaz", x: "50%", y: "21%", d: 0.8 },
  { s: "WARN", label: "Integralni krekeri", x: "8%", y: "80%", d: 1.6 },
  { s: "PASS", label: "Ovsene pahuljice", x: "54%", y: "86%", d: 2.4 },
] as const;

const TONE = { PASS: "text-pass border-pass/40", WARN: "text-warn border-warn/40", FAIL: "text-fail border-fail/40" } as const;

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
      const code = err instanceof AuthError ? err.code : "AUTH_FAILED";
      const key = `auth.err.${code}`;
      setError(hasKey(key) ? t(key) : t("auth.err.AUTH_FAILED"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-svh lg:grid-cols-[1.1fr_1fr]">
      {/* ── Brand side ── */}
      <aside className="relative hidden overflow-hidden bg-carbon text-[#edede4] lg:block">
        <div aria-hidden className="absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <motion.div
          aria-hidden
          className="absolute -left-40 top-1/3 size-[36rem] rounded-full bg-[radial-gradient(circle,rgb(160_241_16/0.28),transparent_65%)] blur-2xl"
          animate={{ x: [0, 80, 0], y: [0, -40, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          aria-hidden
          className="absolute -right-24 -top-24 size-[28rem] rounded-full bg-[radial-gradient(circle,rgb(255_255_255/0.08),transparent_65%)] blur-2xl"
          animate={{ x: [0, -60, 0], y: [0, 50, 0] }}
          transition={{ duration: 20, repeat: Infinity, ease: "easeInOut" }}
        />
        {/* scan line */}
        <motion.div
          aria-hidden
          className="absolute inset-x-0 h-px bg-gradient-to-r from-transparent via-[#a0f110] to-transparent shadow-[0_0_24px_4px_rgb(160_241_16/0.45)]"
          animate={{ top: ["8%", "92%", "8%"] }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        />
        <div className="absolute inset-0">
          {CHIPS.map((c) => (
            <motion.div
              key={c.label}
              className={clsx("absolute flex items-center gap-2 rounded-full border bg-white/[0.04] px-4 py-2 font-mono text-[12px] backdrop-blur-md", TONE[c.s])}
              style={{ left: c.x, top: c.y }}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: [0, 1, 1, 0.55], y: [16, 0, -6, 0] }}
              transition={{ duration: 6, delay: c.d, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
            >
              <span className="size-1.5 rounded-full bg-current" /> {c.s} <span className="text-white/70">{c.label}</span>
            </motion.div>
          ))}
        </div>
        <div className="relative flex h-full flex-col justify-between p-12">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark size={30} draw />
            <span className="font-display text-[19px] font-bold tracking-[-0.03em]">LabelLens<span className="text-[#a0f110]">.</span></span>
          </Link>
          <div>
            <h1 className="max-w-md font-display text-5xl font-bold leading-[1.02] tracking-[-0.04em]">
              {t("auth.hero1")} <span className="text-[#a0f110]">{t("auth.hero2")}</span>
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-white/60">{t("auth.heroBody")}</p>
            <div className="mt-10 grid max-w-xl grid-cols-3 gap-3">
              {ROLES.map(({ id, icon: Icon }, i) => (
                <motion.div
                  key={id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 + i * 0.12, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md"
                >
                  <Icon className="size-5 text-[#a0f110]" />
                  <div className="mt-3 text-[14px] font-medium">{t(`role.${id}`)}</div>
                  <p className="mt-1 text-[12px] leading-snug text-white/50">{t(`role.${id}.can`)}</p>
                </motion.div>
              ))}
            </div>
          </div>
          <p className="font-mono text-[11px] tracking-[0.12em] text-white/35">{t("auth.footer")}</p>
        </div>
      </aside>

      {/* ── Form side ── */}
      <main className="relative flex flex-col px-5 py-6 md:px-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--orb-signal),transparent_55%)]" />
        <div className="relative flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-[13px] text-ink-dim transition hover:text-ink">
            <ArrowLeft className="size-4" /> {t("auth.back")}
          </Link>
          <div className="flex items-center gap-2"><LangToggle /><ThemeToggle /></div>
        </div>

        <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMark size={34} draw />
            <span className="font-display text-2xl font-bold tracking-[-0.03em]">LabelLens<span className="text-signal-ink">.</span></span>
          </div>
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            className="spot p-7 md:p-9"
          >
            <div className="relative mb-7 grid grid-cols-2 rounded-full border border-line bg-canvas p-1">
              {(["in", "up"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError(""); }}
                  className={clsx("relative z-10 h-10 rounded-full text-[14px] font-medium transition-colors", mode === m ? "text-carbon" : "text-ink-dim hover:text-ink")}
                >
                  {mode === m && <motion.span layoutId="auth-tab" className="absolute inset-0 -z-10 rounded-full bg-signal" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  {t(m === "in" ? "auth.signIn" : "auth.signUp")}
                </button>
              ))}
            </div>

            <h2 className="font-display text-3xl font-bold tracking-[-0.03em] text-ink">{t(mode === "in" ? "auth.welcome" : "auth.create")}</h2>
            <p className="mt-2 text-[14px] text-ink-dim">{t(mode === "in" ? "auth.welcomeBody" : "auth.createBody")}</p>

            {!supabaseConfigured ? (
              <p className="mt-6 rounded-xl border border-warn/40 bg-warn/10 p-4 text-[14px] text-ink">{t("auth.notConfigured")}</p>
            ) : (
              <form onSubmit={submit} className="mt-7 space-y-4">
                <AnimatePresence initial={false}>
                  {mode === "up" && (
                    <motion.label key="name" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="block overflow-hidden">
                      <span className="mb-1.5 block text-[13px] text-ink-dim">{t("auth.name")}</span>
                      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="name" className={INPUT} placeholder={t("auth.namePh")} />
                    </motion.label>
                  )}
                </AnimatePresence>
                <label className="block">
                  <span className="mb-1.5 block text-[13px] text-ink-dim">{t("auth.email")}</span>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={INPUT} placeholder="ime@primer.rs" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[13px] text-ink-dim">{t("auth.password")}</span>
                  <span className="relative block">
                    <input
                      type={show ? "text" : "password"}
                      required
                      minLength={mode === "up" ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === "in" ? "current-password" : "new-password"}
                      className={`${INPUT} pr-12`}
                    />
                    <button type="button" onClick={() => setShow((s) => !s)} aria-label={t(show ? "auth.hide" : "auth.show")} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink">
                      {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </span>
                  {mode === "up" && <span className="mt-1.5 block text-[12px] text-ink-faint">{t("auth.pwHint")}</span>}
                </label>
                <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
                {error && <p role="alert" className="rounded-xl border border-fail/40 bg-fail/5 px-4 py-3 text-[13px] text-ink">{error}</p>}
                <button type="submit" disabled={busy} className="btn-signal mt-2 w-full">
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                  {t(mode === "in" ? "auth.signIn" : "auth.signUp")}
                </button>
                {mode === "up" && <p className="text-center text-[12px] text-ink-faint">{t("auth.roleNote")}</p>}
              </form>
            )}
          </motion.div>
          <Link href="/" className="mt-6 text-center text-[13px] text-ink-dim underline-offset-4 hover:text-ink hover:underline">{t("auth.guest")}</Link>
        </div>
      </main>
    </div>
  );
}

const INPUT = "h-12 w-full rounded-xl border border-line bg-canvas px-4 text-[15px] text-ink placeholder:text-ink-faint transition focus:border-signal focus:outline-none focus:ring-4 focus:ring-signal/15";
