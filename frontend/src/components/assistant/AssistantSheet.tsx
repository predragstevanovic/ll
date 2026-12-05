"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { ArrowUp, Bot, Check, ListPlus, Loader2, LogIn, Wrench } from "lucide-react";
import { Sheet } from "@/components/scanner/Sheet";
import { askAssistant, type AssistantReply, type ChatTurn } from "@/lib/api";
import { assistantContext } from "@/lib/assistant";
import { useAuth } from "@/lib/auth";
import { activeSpace } from "@/lib/collections";
import { useT, type Key } from "@/lib/i18n";
import { useMembers } from "@/lib/members";
import { shopping } from "@/lib/shopping";
import type { ApiError, RuleProfile } from "@/lib/types";

interface Msg extends ChatTurn { steps?: AssistantReply["steps"]; actions?: AssistantReply["actions"]; added?: boolean }

const STARTERS = ["as.q1", "as.q2", "as.q3", "as.q4"] as const;
const KEY = "ll-assistant";

/**
 * Chat with an agent that looks things up in the household's scanned products
 * (search, totals, swaps from the product base) and can put items on the list.
 */
export function AssistantSheet({ open, rules, onClose }: { open: boolean; rules: RuleProfile; onClose: () => void }) {
  const { t } = useT();
  const { session } = useAuth();
  const people = useMembers();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);

  // The conversation survives closing the sheet (this tab only).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore once
    try { setMsgs(JSON.parse(sessionStorage.getItem(KEY) ?? "[]")); } catch { /* fresh */ }
  }, []);
  useEffect(() => { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-24))); end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  const send = async (q: string) => {
    if (!q.trim() || busy || !session) return;
    const history: Msg[] = [...msgs, { role: "user", text: q.trim() }];
    setMsgs(history); setText(""); setBusy(true); setErr("");
    try {
      const ctx = await assistantContext(rules, people, t);
      const r = await askAssistant(history.slice(-12).map(({ role, text }) => ({ role, text })), ctx, session.access_token);
      setMsgs((m) => [...m, { role: "assistant", text: r.reply, steps: r.steps, actions: r.actions }]);
    } catch (e) {
      const code = (e as ApiError).code;
      setErr(t((code === "RATE_LIMITED" || code === "SIGN_IN_REQUIRED" ? `as.err.${code}` : "as.err") as Key));
    } finally {
      setBusy(false);
    }
  };

  const applyList = (i: number, items: string[]) => {
    shopping.add(activeSpace(), items);
    setMsgs((m) => m.map((x, j) => (j === i ? { ...x, added: true } : x)));
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("as.title")} eyebrow={<><Bot className="size-3.5" /> {t("as.kicker").toUpperCase()}</>} wide>
      {!session ? (
        <div className="text-center">
          <p className="text-[14px] leading-relaxed text-ink-dim">{t("as.signIn")}</p>
          <a href="/login?next=%2F%3Fassistant%3D1" className="btn-signal mt-4 inline-flex !h-11 !rounded-xl px-5"><LogIn className="size-4" /> {t("auth.signIn")}</a>
        </div>
      ) : (
        <div className="flex min-h-[50dvh] flex-col">
          <div className="flex-1 space-y-3">
            {!msgs.length && (
              <div>
                <p className="text-[14px] leading-relaxed text-ink-dim">{t("as.intro")}</p>
                <div className="mt-4 flex flex-col gap-2">
                  {STARTERS.map((k) => (
                    <button key={k} onClick={() => send(t(k))} className="rounded-2xl border border-line bg-canvas px-4 py-3 text-left text-[14px] text-ink hover:border-signal">{t(k)}</button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={clsx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div className={clsx("max-w-[88%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed", m.role === "user" ? "bg-ink text-canvas" : "border border-line bg-canvas text-ink")}>
                  {m.steps && m.steps.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {m.steps.map((s, j) => (
                        <span key={j} title={s.summary} className="inline-flex items-center gap-1 rounded-md bg-panel-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-faint"><Wrench className="size-3" /> {t(`as.tool.${s.tool}` as Key)}</span>
                      ))}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.actions?.filter((a) => a.type === "list_add" && a.items.length).map((a, j) => (
                    <button key={j} disabled={m.added} onClick={() => applyList(i, a.items)} className="mt-2.5 flex w-full items-center gap-2 rounded-xl border border-signal/50 bg-signal/10 px-3 py-2 text-left text-[13px] text-ink disabled:opacity-70">
                      {m.added ? <Check className="size-4 text-pass" /> : <ListPlus className="size-4 text-signal-ink" />}
                      <span className="min-w-0 flex-1">{m.added ? t("as.added") : t("as.addList")}<span className="block truncate text-[12px] text-ink-dim">{a.items.join(", ")}</span></span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {busy && <div className="flex items-center gap-2 text-[13px] text-ink-faint"><Loader2 className="size-4 animate-spin" /> {t("as.thinking")}</div>}
            {err && <p role="alert" className="text-[13px] text-fail">{err}</p>}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="sticky bottom-0 mt-4 flex items-end gap-1.5 rounded-2xl border border-line bg-canvas p-1.5 pl-4 focus-within:border-signal">
            <textarea
              value={text} rows={1}
              onChange={(e) => setText(e.target.value.slice(0, 1000))}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
              placeholder={t("as.ph")} aria-label={t("as.ph")}
              className="max-h-32 min-h-10 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-ink placeholder:text-ink-faint focus:outline-none"
            />
            <button type="submit" aria-label={t("as.send")} disabled={!text.trim() || busy} className="flex size-10 items-center justify-center rounded-xl bg-signal text-carbon disabled:opacity-30"><ArrowUp className="size-5" /></button>
          </form>
          {msgs.length > 0 && <button onClick={() => { setMsgs([]); setErr(""); }} className="mt-2 self-center text-[12px] text-ink-faint hover:text-ink">{t("as.new")}</button>}
          <p className="mt-1 text-center text-[11px] text-ink-faint">{t("as.privacy")}</p>
        </div>
      )}
    </Sheet>
  );
}
