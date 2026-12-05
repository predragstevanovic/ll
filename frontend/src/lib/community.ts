"use client";

import type { ManualEntry } from "./manual";
import { validBarcode } from "./off";
import { supabase, supabaseConfigured } from "./supabase";

export type SubmitResult = "pending" | "approved" | "signin" | "error";

/**
 * A label typed (or read by AI and checked) for a barcode: goes to the
 * community base. The same values from a second person publish it for
 * everyone (database function submit_product); otherwise an analyst reviews it.
 */
export async function submitLabel(e: ManualEntry): Promise<SubmitResult | null> {
  if (!e.barcode || !validBarcode(e.barcode) || !supabaseConfigured) return null;
  const { data: s } = await supabase().auth.getSession();
  if (!s.session) return "signin";
  const { data, error } = await supabase().rpc("submit_product", {
    p: { barcode: e.barcode, name: e.name, nutrition: e.nutrition, ingredients: e.ingredientsText },
  });
  if (error) return "error";
  return data === "approved" ? "approved" : "pending";
}

export interface Submission {
  id: string; barcode: string; name: string; brand: string | null; nutrition: Record<string, number | null>;
  ingredients: string | null; confirmed_by: string[]; status: string; created_at: string;
}

export async function pendingSubmissions(): Promise<Submission[]> {
  const { data } = await supabase().from("product_submissions").select("*").eq("status", "pending").order("created_at").limit(100);
  return (data ?? []) as Submission[];
}

export async function review(id: string, approve: boolean) {
  const { error } = await supabase().rpc("review_submission", { p_id: id, p_approve: approve, p_patch: null });
  if (error) throw error;
}
