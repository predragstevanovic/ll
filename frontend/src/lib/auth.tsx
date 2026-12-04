"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured, type AppUser } from "./supabase";

interface AuthState {
  ready: boolean;
  session: Session | null;
  account: AppUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export class AuthError extends Error {
  constructor(public code: string, message?: string) {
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
    if (error) throw new AuthError(/invalid/i.test(error.message) ? "INVALID_CREDENTIALS" : "AUTH_FAILED", error.message);
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new AuthError(body.code ?? "AUTH_FAILED", body.message);
    }
    await signIn(email, password);
  }, [signIn]);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
  }, []);

  const value = useMemo(() => ({ ready, session, account, signIn, signUp, signOut }), [ready, session, account, signIn, signUp, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
