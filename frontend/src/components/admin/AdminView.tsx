"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { Check, Loader2, Pencil, Plus, Tags, Trash2, Users, X } from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
import { Analytics } from "./Analytics";
import { CommunityQueue } from "./CommunityQueue";
import { RecallForm } from "./RecallForm";
import { useAuth } from "@/lib/auth";
import { useCategories } from "@/lib/categories";
import { type Key, useT } from "@/lib/i18n";
import { PRESETS } from "@/lib/rules";
import { supabase, type AppUser, type Category, type Role } from "@/lib/supabase";

const COLORS = ["#a0f110", "#7dd3fc", "#fbbf24", "#f472b6", "#f87171", "#a78bfa", "#34d399", "#fb923c"];

/** Admin: product categories and account roles. Writes are allowed only for admins by RLS. */
export function AdminView() {
  const { account } = useAuth();
  return (
    <RequireRole role="analyst">
      <div className="mx-auto max-w-6xl px-5 pb-40 pt-28 md:px-8">
        <Header />
        <div className="grid gap-5">
          <Analytics />
          <div className="grid gap-5 lg:grid-cols-2">
            <CommunityQueue />
            <RecallForm />
          </div>
        </div>
        {account?.role === "admin" && (
          <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <CategoriesCard />
            <UsersCard />
          </div>
        )}
      </div>
    </RequireRole>
  );
}

function Header() {
  const { t } = useT();
  return (
    <div className="mb-8">
      <span className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">ADMIN</span>
      <h1 className="mt-2 font-display text-4xl font-bold tracking-[-0.03em] text-ink">{t("adm.title")}</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-ink-dim">{t("adm.body")}</p>
    </div>
  );
}

const EMPTY = { name: "", description: "", color: COLORS[0], preset_id: "" };

function CategoriesCard() {
  const { t } = useT();
  const { items, loading, reload } = useCategories();
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    setError("");
    const row = { name: form.name.trim(), description: form.description.trim() || null, color: form.color, preset_id: form.preset_id || null };
    const q = editing == null ? supabase().from("categories").insert(row) : supabase().from("categories").update(row).eq("id", editing);
    const { error: err } = await q;
    setBusy(false);
    if (err) { setError(/duplicate|unique/i.test(err.message) ? t("adm.dup") : t("adm.err")); return; }
    setForm(EMPTY);
    setEditing(null);
    void reload();
  };

  const edit = (c: Category) => { setEditing(c.id); setForm({ name: c.name, description: c.description ?? "", color: c.color, preset_id: c.preset_id ?? "" }); };
  const remove = async (c: Category) => {
    if (!confirm(t("adm.deleteQ", { x: c.name }))) return;
    await supabase().from("categories").delete().eq("id", c.id);
    void reload();
  };

  return (
    <section className="spot p-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><Tags className="size-4" /> {t("adm.categories")} · {items.length}</h2>

      <form onSubmit={submit} className="mt-5 grid gap-3 rounded-2xl border border-line bg-canvas p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.slice(0, 60) })} placeholder={t("adm.name")} className={INPUT} required />
          <select value={form.preset_id} onChange={(e) => setForm({ ...form, preset_id: e.target.value })} className={INPUT} aria-label={t("adm.preset")}>
            <option value="">{t("adm.noPreset")}</option>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{t(`preset.${p.id}` as Key)}</option>)}
          </select>
        </div>
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 240) })} placeholder={t("adm.desc")} className={INPUT} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1.5" role="radiogroup" aria-label={t("adm.color")}>
            {COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={form.color === c} onClick={() => setForm({ ...form, color: c })} className={clsx("size-7 rounded-full border-2 transition", form.color === c ? "scale-110 border-ink" : "border-transparent")} style={{ background: c }} />
            ))}
          </div>
          <div className="flex gap-2">
            {editing != null && <button type="button" onClick={() => { setEditing(null); setForm(EMPTY); }} className="btn-ghost h-10 px-4 text-[14px]"><X className="size-4" /> {t("adm.cancel")}</button>}
            <button disabled={busy} className="btn-signal h-10 px-5 text-[14px]">
              {busy ? <Loader2 className="size-4 animate-spin" /> : editing != null ? <Check className="size-4" /> : <Plus className="size-4" />}
              {editing != null ? t("adm.update") : t("adm.add")}
            </button>
          </div>
        </div>
        {error && <p className="text-[13px] text-fail">{error}</p>}
      </form>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-ink-faint" /></div> : (
        <ul className="mt-4 divide-y divide-line">
          {items.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-3">
              <span className="size-3 shrink-0 rounded-full" style={{ background: c.color }} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] text-ink">{c.name}</div>
                <div className="truncate text-[12px] text-ink-faint">{[c.description, c.preset_id && t(`preset.${c.preset_id}` as Key)].filter(Boolean).join(" · ")}</div>
              </div>
              <button onClick={() => edit(c)} aria-label={t("adm.edit")} className="p-1.5 text-ink-faint hover:text-ink"><Pencil className="size-4" /></button>
              <button onClick={() => remove(c)} aria-label={t("adm.delete")} className="p-1.5 text-ink-faint hover:text-fail"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function UsersCard() {
  const { t } = useT();
  const { account } = useAuth();
  const [users, setUsers] = useState<AppUser[] | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase().from("app_users").select("*").order("created_at");
    setUsers((data as AppUser[] | null) ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const setRole = async (u: AppUser, role: Role) => {
    setSavingId(u.id);
    await supabase().from("app_users").update({ role }).eq("id", u.id);
    setSavingId(null);
    void load();
  };

  return (
    <section className="spot p-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><Users className="size-4" /> {t("adm.users")} · {users?.length ?? "…"}</h2>
      <div className="mt-4 grid grid-cols-2 gap-2 text-[11px] leading-snug text-ink-faint sm:grid-cols-4">
        {(["admin", "analyst", "coach", "user"] as const).map((r) => (
          <div key={r} className="rounded-xl border border-line bg-canvas p-2.5"><span className="block text-[12px] font-medium text-ink">{t(`role.${r}`)}</span>{t(`role.${r}.can`)}</div>
        ))}
      </div>
      {!users ? <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-ink-faint" /></div> : (
        <ul className="mt-4 divide-y divide-line">
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-panel-2 font-display text-[14px] font-bold text-ink">{(u.display_name || u.email)[0]?.toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] text-ink">{u.display_name || u.email}</div>
                <div className="truncate text-[12px] text-ink-faint">{u.email}</div>
              </div>
              {savingId === u.id && <Loader2 className="size-4 animate-spin text-ink-faint" />}
              <select
                value={u.role}
                disabled={u.id === account?.id}
                title={u.id === account?.id ? t("adm.selfRole") : undefined}
                onChange={(e) => setRole(u, e.target.value as Role)}
                className="h-9 rounded-lg border border-line bg-canvas px-2 text-[13px] text-ink disabled:opacity-60"
                aria-label={t("adm.role")}
              >
                {(["admin", "analyst", "coach", "user"] as const).map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
              </select>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const INPUT = "h-10 w-full rounded-xl border border-line bg-panel px-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none";
