"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { Check, ClipboardList, Copy, Link2, Loader2, MessageSquare, Send, Sparkles, Stethoscope, UserMinus } from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
import { coachBrief } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { addNote, assignRules, clientDetail, clients, coachInvite, endLink, notesFor, type ClientDetail, type ClientItem, type ClientRow, type Note } from "@/lib/coach";
import { localeOf, useT, type Key } from "@/lib/i18n";
import { rulesFor, TEMPLATES, type TemplateId } from "@/lib/members";

const DOT: Record<string, string> = { PASS: "bg-pass", WARN: "bg-warn", FAIL: "bg-fail" };

/** Nutritionist portal: clients who gave consent, their products, comments, assigned rules and an AI brief. */
export function CoachView() {
  return (
    <RequireRole role="coach">
      <Portal />
    </RequireRole>
  );
}

function Portal() {
  const { t } = useT();
  const [list, setList] = useState<ClientRow[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => void clients().then(setList).catch(() => setList([])), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
  useEffect(load, [load]);

  const invite = async () => {
    const url = await coachInvite();
    setLink(url);
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
  };
  const client = list?.find((c) => c.id === sel) ?? null;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-40 pt-28 md:px-8">
      <span className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">{t("co.kicker").toUpperCase()}</span>
      <h1 className="mt-2 font-display text-4xl font-bold tracking-[-0.03em] text-ink">{t("co.title")}</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-ink-dim">{t("co.body")}</p>

      <div className="mt-8 grid gap-5 lg:grid-cols-[340px_1fr]">
        <section className="spot self-start p-5">
          <h2 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint"><Stethoscope className="size-4" /> {t("co.clients").toUpperCase()} · {list?.length ?? "…"}</h2>
          <button onClick={invite} className="btn-signal mt-4 !h-11 w-full !rounded-xl text-[14px]"><Link2 className="size-4" /> {t("co.invite")}</button>
          {link && (
            <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-line bg-canvas p-1 pl-3">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-dim">{link}</span>
              <button onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); }} aria-label={t("sy.copy")} className="flex size-8 items-center justify-center rounded-lg bg-panel-2">{copied ? <Check className="size-4 text-pass" /> : <Copy className="size-4" />}</button>
            </div>
          )}
          {link && <p className="mt-1.5 text-[12px] text-ink-dim">{t("co.inviteHint")}</p>}
          {!list ? <Loader2 className="mx-auto mt-6 size-5 animate-spin text-ink-faint" /> : !list.length ? <p className="mt-4 text-[13px] text-ink-faint">{t("co.none")}</p> : (
            <ul className="mt-4 flex flex-col gap-1">
              {list.map((c) => (
                <li key={c.id}>
                  <button onClick={() => setSel(c.id)} className={clsx("w-full rounded-xl px-3 py-2.5 text-left", sel === c.id ? "bg-signal/15" : "hover:bg-panel-2")}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-[14px] text-ink">{c.name}</span><span className="font-mono text-[11px] text-ink-faint num">{c.scans}</span></div>
                    <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-line">
                      {c.scans > 0 && <><span className="bg-pass" style={{ width: `${(c.pass / c.scans) * 100}%` }} /><span className="bg-warn" style={{ width: `${((c.scans - c.pass - c.fail) / c.scans) * 100}%` }} /><span className="bg-fail" style={{ width: `${(c.fail / c.scans) * 100}%` }} /></>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {client ? <ClientPanel key={client.id} client={client} onEnded={() => { setSel(null); load(); }} /> : (
          <section className="spot flex min-h-64 items-center justify-center p-6 text-[14px] text-ink-faint">{t("co.pick")}</section>
        )}
      </div>
    </div>
  );
}

function ClientPanel({ client, onEnded }: { client: ClientRow; onEnded: () => void }) {
  const { t, lang } = useT();
  const { session } = useAuth();
  const [d, setD] = useState<ClientDetail | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [noteFor, setNoteFor] = useState<ClientItem | null>(null);
  const [text, setText] = useState("");
  const [tpl, setTpl] = useState<TemplateId>("diabetes");
  const [msg, setMsg] = useState("");
  const [assigned, setAssigned] = useState(false);
  const [brief, setBrief] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void clientDetail(client.id).then(setD).catch(() => setD({ rules: null, members: null, items: [] }));
    void notesFor(client.id).then(setNotes);
  }, [client.id]);

  const send = async () => {
    if (!text.trim()) return;
    await addNote(client.id, text.trim(), noteFor ?? undefined);
    setText(""); setNoteFor(null);
    setNotes(await notesFor(client.id));
  };
  const assign = async () => {
    await assignRules(client.id, rulesFor(tpl), msg.trim());
    setAssigned(true); setMsg("");
  };
  const makeBrief = async () => {
    if (!d || !session) return;
    setBusy(true);
    const items = d.items.slice(0, 120);
    const problems = new Map<string, number>();
    items.forEach((i) => i.rules?.forEach((r) => problems.set(r, (problems.get(r) ?? 0) + 1)));
    try {
      const r = await coachBrief({
        client: client.name, days: 60, scans: items.length,
        pass: items.filter((i) => i.status === "PASS").length, warn: items.filter((i) => i.status === "WARN").length, fail: items.filter((i) => i.status === "FAIL").length,
        topProblems: [...problems.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
        failedProducts: items.filter((i) => i.status === "FAIL").slice(0, 15).map((i) => i.name),
        rules: d.rules, household: d.members,
      }, session.access_token);
      setBrief(r.text);
    } catch { setBrief(t("co.briefErr")); }
    setBusy(false);
  };
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeOf(lang), { day: "numeric", month: "short" });

  return (
    <div className="grid gap-5">
      <section className="spot p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-ink">{client.name}</h2>
            <p className="text-[12px] text-ink-faint">{client.email} · {t("co.since", { d: day(client.since) })}</p>
          </div>
          <button onClick={async () => { if (!confirm(t("co.endQ", { x: client.name }))) return; await endLink(session!.user.id, client.id); onEnded(); }} className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint hover:text-fail"><UserMinus className="size-4" /> {t("co.end")}</button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {(["PASS", "WARN", "FAIL"] as const).map((s) => {
            const n = d?.items.filter((i) => i.status === s).length ?? 0;
            return <div key={s} className="rounded-xl border border-line bg-canvas p-3"><div className="font-display text-2xl font-bold text-ink num">{n}</div><div className="flex items-center justify-center gap-1.5 text-[11px] text-ink-faint"><span className={clsx("size-2 rounded-full", DOT[s])} /> {t(`rep.s.${s}` as Key)}</div></div>;
          })}
        </div>
        {d?.members && d.members.length > 0 && <p className="mt-3 text-[12px] text-ink-dim">{t("co.household")}: {d.members.map((m) => `${m.name} (${t(`fm.t.${m.template}` as Key)})`).join(", ")}</p>}
        <div className="mt-4 rounded-2xl border border-line bg-canvas p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[14px] font-medium text-ink"><Sparkles className="size-4 text-signal-ink" /> {t("co.brief")}</h3>
            <button onClick={makeBrief} disabled={busy || !d?.items.length} className="btn-ghost h-9 px-3 text-[13px] disabled:opacity-40">{busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {brief ? t("wk.noteAgain") : t("co.briefMake")}</button>
          </div>
          {brief && <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{brief}</p>}
        </div>
      </section>

      <section className="spot p-6">
        <h3 className="flex items-center gap-2 text-[14px] font-medium text-ink"><ClipboardList className="size-4" /> {t("co.products")}</h3>
        {!d ? <Loader2 className="mt-4 size-5 animate-spin text-ink-faint" /> : !d.items.length ? <p className="mt-2 text-[13px] text-ink-faint">{t("co.noItems")}</p> : (
          <ul className="mt-3 max-h-96 divide-y divide-line overflow-y-auto">
            {d.items.map((i) => (
              <li key={i.hash} className="flex items-center gap-3 py-2">
                <span className={clsx("size-2.5 shrink-0 rounded-full", DOT[i.status ?? ""] ?? "bg-line")} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[14px] text-ink">{i.name ?? "?"}</span><span className="block truncate text-[11px] text-ink-faint">{[i.brand, day(i.at), i.nutrition?.sugarG != null ? `${t("wk.sugar")} ${i.nutrition.sugarG} g` : null, i.nutrition?.saltG != null ? `${t("wk.salt")} ${i.nutrition.saltG} g` : null].filter(Boolean).join(" · ")}</span></span>
                <button onClick={() => setNoteFor(i)} aria-label={t("co.comment")} title={t("co.comment")} className="flex size-8 items-center justify-center rounded-full text-ink-faint hover:bg-panel-2 hover:text-ink"><MessageSquare className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="spot p-6">
          <h3 className="text-[14px] font-medium text-ink">{t("co.notes")}</h3>
          {noteFor && <p className="mt-2 rounded-lg bg-panel-2 px-2.5 py-1.5 text-[12px] text-ink-dim">{t("co.about")}: {noteFor.name} <button onClick={() => setNoteFor(null)} className="ml-1 text-ink-faint">×</button></p>}
          <div className="mt-2 flex items-end gap-1.5">
            <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 2000))} rows={2} placeholder={t("co.notePh")} className="min-w-0 flex-1 rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none" />
            <button onClick={send} disabled={!text.trim()} aria-label={t("as.send")} className="flex size-10 items-center justify-center rounded-xl bg-signal text-carbon disabled:opacity-30"><Send className="size-4" /></button>
          </div>
          <ul className="mt-3 space-y-2">
            {notes.map((n) => <li key={n.id} className="rounded-xl border border-line px-3 py-2 text-[13px]"><div className="text-[11px] text-ink-faint">{day(n.created_at)}{n.product && ` · ${n.product}`}</div><div className="whitespace-pre-wrap text-ink">{n.body}</div></li>)}
          </ul>
        </section>
        <section className="spot p-6">
          <h3 className="text-[14px] font-medium text-ink">{t("co.assign")}</h3>
          <p className="mt-1 text-[12px] text-ink-dim">{t("co.assignHint")}</p>
          <select value={tpl} onChange={(e) => { setTpl(e.target.value as TemplateId); setAssigned(false); }} className="mt-3 h-10 w-full rounded-xl border border-line bg-canvas px-2 text-[14px] text-ink" aria-label={t("fm.template")}>
            {TEMPLATES.map((x) => <option key={x.id} value={x.id}>{t(`fm.t.${x.id}` as Key)}</option>)}
          </select>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value.slice(0, 1000))} rows={2} placeholder={t("co.assignPh")} className="mt-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none" />
          <button onClick={assign} className="btn-signal mt-2 !h-10 !rounded-xl px-4 text-[14px]">{assigned ? <Check className="size-4" /> : <ClipboardList className="size-4" />} {assigned ? t("co.assigned") : t("co.assignSend")}</button>
        </section>
      </div>
    </div>
  );
}
