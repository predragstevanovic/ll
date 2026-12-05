"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured, type AppUser } from "./supabase";
import { startSync } from "./sync";

interface AuthState {
  ready: boolean;
  session: Session | null;
  account: AppUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** Creates the account unconfirmed; a 6-digit code goes to the e-mail. */
  /** true when a code was e-mailed and must be entered; false when already signed in. */
  signUp: (name: string, email: string, password: string, lang: string) => Promise<boolean>;
  /** Confirms the code, then signs in. */
  verify: (email: string, password: string, code: string) => Promise<void>;
  resend: (email: string, lang: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export class AuthError extends Error {
  constructor(public code: string, message?: string, public data: Record<string, unknown> = {}) {
    super(message ?? code);
  }
}

/** Supabase session + the account row (role) from public.app_users. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!supabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [account, setAccount] = useState<AppUser | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const sb = supabase();
    let alive = true;
    const load = async (s: Session | null) => {
      if (!alive) return;
      setSession(s);
      void startSync(s?.user.id ?? null);
      if (!s) { setAccount(null); setReady(true); return; }
      const { data } = await sb.from("app_users").select("*").eq("id", s.user.id).maybeSingle();
      if (!alive) return;
      setAccount((data as AppUser | null) ?? null);
      setReady(true);
    };
    sb.auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === "TOKEN_REFRESHED") { setSession(s); return; }
      if (event !== "INITIAL_SESSION") void load(s);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) {
      const code = /not confirmed/i.test(error.message) ? "EMAIL_NOT_CONFIRMED" : /invalid/i.test(error.message) ? "INVALID_CREDENTIALS" : "AUTH_FAILED";
      throw new AuthError(code, error.message);
    }
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string, lang: string) => {
    const r = await post("/api/auth/signup", { name, email, password, lang });
    if (r.pending) return true;
    await signIn(email, password);
    return false;
  }, [signIn]);

  const verify = useCallback(async (email: string, password: string, code: string) => {
    await post("/api/auth/verify", { email, code });
    await signIn(email, password);
  }, [signIn]);

  const resend = useCallback(async (email: string, lang: string) => {
    await post("/api/auth/resend", { email, lang });
  }, []);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ ready, session, account, signIn, signUp, verify, resend, signOut }),
    [ready, session, account, signIn, signUp, verify, resend, signOut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

async function post(url: string, body: object) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw new AuthError(b.code ?? "AUTH_FAILED", b.message, b);
  }
  return (await res.json().catch(() => ({}))) as { pending?: boolean };
}
