"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, supabaseConfigured, type Category } from "./supabase";

/** Admin-managed product categories (public read, admin write via RLS). */
export function useCategories() {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(supabaseConfigured);

  const reload = useCallback(async () => {
    if (!supabaseConfigured) return;
    const { data } = await supabase().from("categories").select("id,name,description,color,preset_id").order("name");
    setItems((data as Category[] | null) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void reload();
  }, [reload]);

  return { items, loading, reload };
}
