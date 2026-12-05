"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, CircleAlert, OctagonX, Plus, Trash2, UsersRound, X } from "lucide-react";
import { useT, type Key } from "@/lib/i18n";
import { members, TEMPLATES, useMembers, type TemplateId } from "@/lib/members";
import { evaluateSubject, type Subject } from "@/lib/subject";
import { ruleText } from "@/lib/ruleText";
import type { Status } from "@/lib/types";

const ICON = { PASS: Check, WARN: CircleAlert, FAIL: OctagonX } as const;
const TONE: Record<Status, string> = {
  PASS: "border-pass/40 bg-pass/8 text-pass",
  WARN: "border-warn/40 bg-warn/8 text-warn",
  FAIL: "border-fail/40 bg-fail/8 text-fail",
};

/** Under the verdict: the same product judged for every household member's profile. */
export function FamilyMatrix({ subject }: { subject?: Subject }) {
  const { t } = useT();
  const list = useMembers();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [tpl, setTpl] = useState<TemplateId>("diabetes");
  const [edit, setEdit] = useState(false);

  const rows = useMemo(() => subject ? list.map((m) => {
    const v = evaluateSubject(subject, m.rules);
    const reasons = v.triggeredRules.filter((r) => r.severity === (v.status === "FAIL" ? "FAIL" : "WARN")).map((r) => ruleText(r, t));
    return { m, status: (v.status ?? "WARN") as Status, reasons };
  }) : [], [subject, list, t]);

  if (!subject) return null;

  const add = () => {
    if (!name.trim()) return;
    members.add(name, tpl);
    setName(""); setAdding(false);
  };

  return (
    <div className="mt-5 rounded-3xl border border-line bg-panel p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><UsersRound className="size-4" /> {t("fm.title").toUpperCase()}</h3>
        {list.length > 0 && <button onClick={() => setEdit((v) => !v)} className="text-[12px] text-ink-dim underline underline-offset-2 hover:text-ink">{edit ? t("fm.done") : t("fm.edit")}</button>}
      </div>
      {!list.length && !adding && <p className="mt-2 text-[13px] leading-relaxed text-ink-dim">{t("fm.intro")}</p>}

      {rows.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {rows.map(({ m, status, reasons }) => {
            const Icon = ICON[status];
            return (
              <li key={m.id} className={clsx("flex items-start gap-3 rounded-2xl border px-3.5 py-3", TONE[status])}>
                <Icon className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[14px] font-medium text-ink">{m.name}</span>
                    <span className="shrink-0 text-[11px] text-ink-faint">{t(`fm.t.${m.template}` as Key)}</span>
                  </div>
                  <div className="text-[12px]">{t(`rep.s.${status}` as Key)}{reasons.length > 0 && <span className="text-ink-dim"> · {reasons.slice(0, 2).join(" · ")}</span>}</div>
                </div>
                {edit && (
                  <div className="flex shrink-0 items-center gap-1">
                    <select value={m.template} onChange={(e) => members.update(m.id, { template: e.target.value as TemplateId })} aria-label={t("fm.template")} className="h-8 max-w-28 rounded-lg border border-line bg-canvas px-1.5 text-[12px] text-ink">
                      {TEMPLATES.map((x) => <option key={x.id} value={x.id}>{t(`fm.t.${x.id}` as Key)}</option>)}
                    </select>
                    <button onClick={() => members.remove(m.id)} aria-label={t("fm.remove")} className="flex size-8 items-center justify-center rounded-full text-ink-faint hover:bg-fail/10 hover:text-fail"><Trash2 className="size-4" /></button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="mt-3 flex flex-wrap items-center gap-2">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value.slice(0, 30))} placeholder={t("fm.namePh")} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none" />
          <select value={tpl} onChange={(e) => setTpl(e.target.value as TemplateId)} aria-label={t("fm.template")} className="h-10 rounded-xl border border-line bg-canvas px-2 text-[14px] text-ink">
            {TEMPLATES.map((x) => <option key={x.id} value={x.id}>{t(`fm.t.${x.id}` as Key)}</option>)}
          </select>
          <button type="submit" disabled={!name.trim()} className="btn-signal !h-10 !rounded-xl px-4 text-[14px] disabled:opacity-40">{t("fm.add")}</button>
          <button type="button" onClick={() => setAdding(false)} aria-label={t("close")} className="flex size-10 items-center justify-center rounded-xl text-ink-faint hover:text-ink"><X className="size-4" /></button>
        </form>
      ) : (
        <button onClick={() => setAdding(true)} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 text-[13px] text-ink-dim hover:text-ink">
          <Plus className="size-4" /> {t("fm.addMember")}
        </button>
      )}
      {list.length > 0 && <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">{t("fm.disclaimer")}</p>}
    </div>
  );
}
