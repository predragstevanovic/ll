"use client";

import { useEffect, useState } from "react";
import { Check, Stethoscope, UserMinus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { applyAssignment, endLink, myAssignments, myCoaches, myNotes, type Assignment, type MyCoach as Coach, type Note } from "@/lib/coach";
import { localeOf, useT } from "@/lib/i18n";
import { ruleSummaryShort } from "@/lib/coachText";

/** Client side of the nutritionist link: their comments, rules to apply, and ending the link. */
export function MyCoach() {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [coaches, setCoaches] = useState<Coach[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tasks, setTasks] = useState<Assignment[]>([]);
  const load = () => {
    void myCoaches().then(setCoaches);
    void myNotes().then(setNotes);
    void myAssignments().then(setTasks);
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load when signed in
  useEffect(() => { if (session) load(); }, [session]);
  if (!session || !coaches.length) return null;
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });
  const name = (id: string) => coaches.find((c) => c.coach_id === id)?.name ?? "";

  return (
    <section className="spot mt-4 p-6">
      <h2 className="flex items-center gap-2 text-[14px] font-medium text-ink"><Stethoscope className="size-4 text-signal-ink" /> {t("mc.title")}</h2>
      {tasks.filter((a) => !a.applied_at).map((a) => (
        <div key={a.id} className="mt-3 rounded-2xl border border-signal/50 bg-signal/10 p-4">
          <div className="text-[13px] text-ink">{t("mc.rules", { x: name(a.coach_id) })}</div>
          <div className="mt-1 text-[12px] text-ink-dim">{ruleSummaryShort(a.rules, t)}</div>
          {a.message && <p className="mt-2 whitespace-pre-wrap text-[13px] text-ink">{a.message}</p>}
          <button onClick={async () => { await applyAssignment(a); load(); }} className="btn-signal mt-3 !h-10 !rounded-xl px-4 text-[14px]"><Check className="size-4" /> {t("mc.apply")}</button>
        </div>
      ))}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-2">
          {notes.map((n) => <li key={n.id} className="rounded-xl border border-line px-3 py-2 text-[13px]"><div className="text-[11px] text-ink-faint">{name(n.coach_id)} · {day(n.created_at)}{n.product && ` · ${n.product}`}</div><div className="whitespace-pre-wrap text-ink">{n.body}</div></li>)}
        </ul>
      )}
      {!notes.length && !tasks.some((a) => !a.applied_at) && <p className="mt-2 text-[13px] text-ink-dim">{t("mc.none")}</p>}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3">
        {coaches.map((c) => (
          <button key={c.coach_id} onClick={async () => { if (!confirm(t("mc.endQ", { x: c.name }))) return; await endLink(c.coach_id, session.user.id); load(); }} className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint hover:text-fail">
            <UserMinus className="size-3.5" /> {t("mc.end", { x: c.name })}
          </button>
        ))}
      </div>
    </section>
  );
}
