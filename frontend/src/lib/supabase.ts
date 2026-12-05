import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const supabaseConfigured = URL.length > 0 && KEY.length > 0;

let client: SupabaseClient | null = null;

/**
 * Browser client. Uses the publishable key only; every permission is enforced
 * by row-level security in the database (supabase/migrations/002).
 */
export function supabase(): SupabaseClient {
  if (!supabaseConfigured) throw new Error("Supabase is not configured");
  client ??= createClient(URL, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "ll-auth" },
  });
  return client;
}

export type Role = "admin" | "analyst" | "coach" | "user";

export interface AppUser {
  id: string;
  email: string;
  display_name: string | null;
  role: Role;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  description: string | null;
  color: string;
  preset_id: string | null;
}

const RANK: Record<Role, number> = { user: 0, coach: 0, analyst: 1, admin: 2 };

/**
 * Does `role` include the rights of `needed`? admin ⊃ analyst ⊃ user.
 * Coach (nutritionist) is a side branch: user rights plus the coach portal (admins see it too).
 */
export const atLeast = (role: Role | null | undefined, needed: Role) =>
  !!role && (needed === "coach" ? role === "coach" || role === "admin" : RANK[role] >= RANK[needed]);
