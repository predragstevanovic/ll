"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { ArrowUpRight, FileText, Loader2, Trash2 } from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import type { ReportItem } from "@/lib/report";
import { atLeast, supabase } from "@/lib/supabase";

interface Row { id: string; title: string; created_at: string; owner_id: string; items: ReportItem[] }

/** Saved reports. Users see their own; analysts and admins see the whole team's (RLS decides). */
export function ReportsList() {
  return (
    <RequireRole role="user">
      <List />
    </RequireRole>
  );
}

function List() {
  const { t, lang } = useT();
  const { account } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [owners, setOwners] = useState<Map<string, string>>(new Map());
  const team = atLeast(account?.role, "analyst");

  const load = useCallback(async () => {
    const sb = supabase();
    const { data } = await sb.from("reports").select("id,title,created_at,owner_id,items").order("created_at", { ascending: false }).limit(200);
    const list = (data as Row[] | null) ?? [];
    setRows(list);
    const ids = [...new Set(list.map((r) => r.owner_id))];
    if (ids.length) {
      const { data: u } = await sb.from("app_users").select("id,display_name,email").in("id", ids);
      setOwners(new Map((u ?? []).map((x) => [x.id as string, (x.display_name as string) || (x.email as string)])));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const remove = async (id: string) => {
    if (!confirm(t("reps.deleteQ"))) return;
    await supabase().from("reports").delete().eq("id", id);
    void load();
  };

  const fmt = (d: string) => new Date(d).toLocaleDateString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="mx-auto max-w-5xl px-5 pb-40 pt-28 md:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">{team ? t("reps.team") : t("reps.mine")}</span>
          <h1 className="mt-2 font-display text-4xl font-bold tracking-[-0.03em] text-ink">{t("nav.reports")}</h1>
        </div>
        <a href="/report" className="btn-signal h-11 px-5 text-[14px]"><FileText className="size-4" /> {t("reps.current")}</a>
      </div>
      {!rows ? (
        <div className="flex justify-center py-20"><Loader2 className="size-6 animate-spin text-ink-faint" /></div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong p-10 text-center text-[14px] text-ink-dim">{t("reps.empty")}</p>
      ) : (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const n = { PASS: 0, WARN: 0, FAIL: 0 };
            for (const i of r.items) n[i.status]++;
            const canDelete = r.owner_id === account?.id || account?.role === "admin";
            return (
              <li key={r.id} className="spot spot-lift flex items-center gap-4 p-4 transition-transform duration-500 md:p-5">
                <a href={`/report?id=${r.id}`} className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-medium text-ink">{r.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-faint">
                    <span>{fmt(r.created_at)}</span>
                    <span>{t("reps.count", { n: r.items.length })}</span>
                    {team && <span>{owners.get(r.owner_id) ?? "—"}</span>}
                  </div>
                </a>
                <div className="hidden gap-1.5 font-mono text-[11px] sm:flex">
                  {(["PASS", "WARN", "FAIL"] as const).map((s) => n[s] > 0 && (
                    <span key={s} className={clsx("rounded-full border px-2 py-0.5", s === "PASS" ? "border-pass/40 text-pass" : s === "WARN" ? "border-warn/40 text-warn" : "border-fail/40 text-fail")}>{n[s]} {s}</span>
                  ))}
                </div>
                {canDelete && <button onClick={() => remove(r.id)} aria-label={t("reps.delete")} className="p-1 text-ink-faint hover:text-fail"><Trash2 className="size-4" /></button>}
                <a href={`/report?id=${r.id}`} aria-label={t("rep.open")} className="p-1 text-ink-dim hover:text-ink"><ArrowUpRight className="size-5" /></a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
