"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { LabelStreams, type StreamFocus } from "@/components/fx/LabelStreams";
import { LangToggle } from "@/components/fx/LangToggle";
import { ThemeToggle } from "@/components/fx/ThemeToggle";
import { AuthError, useAuth } from "@/lib/auth";
import { hasKey, useT } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

/** Streams converge on the lens right above the form, on every screen size. */
const FOCUS: StreamFocus = { x: 0.5, y: 0.25, mx: 0.5, my: 0.31 };
const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Minimal sign-in: the label streams fill the screen and flow into the lens;
 * the form is a small glass card underneath. Nothing else competes with them.
 */
export function LoginView() {
  const { t, lang } = useT();
  const router = useRouter();
  const { session, account, signIn, signUp, verify, resend, ready } = useAuth();
  const [mode, setMode] = useState<"in" | "up" | "verify">("in");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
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
    if (!(ready && session && account)) return;
    // Signed in: land on the target page from its very top.
    // Next would scroll to the new page's first node (which can be the footer); we take over.
    sessionStorage.setItem("ll-to-top", "1");
    router.replace(next, { scroll: false });
  }, [ready, session, account, next, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const showError = (err: unknown) => {
    const e = err instanceof AuthError ? err : null;
    const key = `auth.err.${e?.code ?? "AUTH_FAILED"}`;
    let msg = hasKey(key) ? t(key) : t("auth.err.AUTH_FAILED");
    if (e?.code === "CODE_INVALID" && typeof e.data.left === "number") msg += " " + t("auth.left", { n: e.data.left });
    if (e?.code === "COOLDOWN" && typeof e.data.wait === "number") setCooldown(e.data.wait);
    setError(msg);
  };

  const toVerify = () => { setMode("verify"); setCode(""); setCooldown(45); };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await fn(); } catch (err) { showError(err); } finally { setBusy(false); }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === "verify") { await verify(email, password, code); return; }
      if (mode === "up") { if (await signUp(name, email, password, lang)) toVerify(); return; }
      try {
        await signIn(email, password);
      } catch (err) {
        // Account created but never confirmed: send a fresh code and ask for it.
        if (err instanceof AuthError && err.code === "EMAIL_NOT_CONFIRMED") {
          await resend(email, lang).catch(() => {});
          toVerify();
          return;
        }
        throw err;
      }
    });
  };

  const submitCode = (c: string) => {
    setCode(c);
    if (c.length === 6) void run(async () => {
      try { await verify(email, password, c); } catch (err) { setCode(""); throw err; }
    });
  };

  const again = () => void run(async () => { await resend(email, lang); setCooldown(45); setCode(""); });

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
        className="pointer-events-none absolute left-1/2 top-[31%] -translate-x-1/2 -translate-y-1/2 md:top-[25%]"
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
      <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-4 md:px-6 md:pt-5">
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
              {t(mode === "in" ? "auth.welcome" : mode === "up" ? "auth.create" : "auth.verifyTitle")}
            </motion.h1>
          </AnimatePresence>

          {!supabaseConfigured ? (
            <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-center text-[14px] text-ink">{t("auth.notConfigured")}</p>
          ) : mode === "verify" ? (
            <form onSubmit={submit} className="rounded-[1.6rem] border border-line bg-[var(--glass)] p-5 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)] backdrop-blur-2xl">
              <p className="flex items-start gap-2.5 text-[14px] leading-relaxed text-ink-dim">
                <MailCheck className="mt-0.5 size-4 shrink-0 text-signal-ink" />
                <span>{t("auth.codeSent")} <b className="font-medium text-ink">{email}</b></span>
              </p>
              <OtpInput value={code} onChange={submitCode} disabled={busy} label={t("auth.code")} />
              <AnimatePresence>
                {error && (
                  <motion.p role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-3 text-center text-[13px] text-fail">
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <button type="submit" disabled={busy || code.length !== 6} className="btn-signal mt-4 !h-12 w-full !rounded-2xl">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                {t("auth.confirm")}
              </button>
              <div className="mt-4 flex items-center justify-between text-[13px]">
                <button type="button" onClick={() => { setMode("up"); setError(""); }} className="text-ink-faint hover:text-ink">{t("auth.changeEmail")}</button>
                <button type="button" onClick={again} disabled={cooldown > 0 || busy} className="font-medium text-ink disabled:text-ink-faint">
                  {cooldown > 0 ? t("auth.resendIn", { s: cooldown }) : t("auth.resend")}
                </button>
              </div>
            </form>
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

          {mode !== "verify" && <p className="mt-5 text-center text-[13px] text-ink-dim">
            {t(mode === "in" ? "auth.noAccount" : "auth.haveAccount")}{" "}
            <button type="button" onClick={toggle} className="font-medium text-ink underline-offset-4 hover:underline">
              {t(mode === "in" ? "auth.signUp" : "auth.signIn")}
            </button>
          </p>}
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

/** Six boxes, one digit each: typing advances, backspace goes back, paste fills all. */
function OtpInput({ value, onChange, disabled, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; label: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { refs.current[Math.min(value.length, 5)]?.focus(); }, [value.length]);
  const set = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, "");
    if (!digits) return;
    const next = (value.slice(0, i) + digits).slice(0, 6);
    onChange(next);
  };
  return (
    <div role="group" aria-label={label} className="mt-5 flex justify-between gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <motion.input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, scale: value[i] ? [1, 1.08, 1] : 1 }}
          transition={{ delay: i * 0.04, duration: 0.3 }}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`${label} ${i + 1}`}
          maxLength={6}
          disabled={disabled}
          value={value[i] ?? ""}
          onChange={(e) => set(i, e.target.value)}
          onPaste={(e) => { e.preventDefault(); set(0, e.clipboardData.getData("text")); }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") { e.preventDefault(); onChange(value.slice(0, value[i] ? i : Math.max(0, i - 1))); }
          }}
          onFocus={(e) => e.target.select()}
          className={clsx(
            "h-14 w-full min-w-0 rounded-2xl border bg-canvas/80 text-center font-mono text-[24px] font-semibold text-ink transition focus:outline-none focus:ring-4 focus:ring-signal/15",
            value[i] ? "border-signal" : "border-line focus:border-signal",
          )}
        />
      ))}
    </div>
  );
}
