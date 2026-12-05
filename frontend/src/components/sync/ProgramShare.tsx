"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Check, Cloud, CloudOff, Copy, Link2, Loader2, LogOut, RefreshCw, Users, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";
import { MAIN, type Space } from "@/lib/collections";
import { createInvite, leaveProgram, people, removePerson, useSyncStatus, type Person } from "@/lib/sync";
import { supabaseConfigured } from "@/lib/supabase";

/** Small line under the program picker: is this list synced, shared, or only on this device? */
export function SyncBadge({ space }: { space?: Space }) {
  const { t } = useT();
  const status = useSyncStatus();
  const { session, ready } = useAuth();
  if (!supabaseConfigured || !ready) return null;
  if (!session) {
    return (
      <a href="/login?next=/%23recent" className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition hover:text-ink">
        <CloudOff className="size-3.5" /> {t("sy.off")} · <span className="underline underline-offset-2">{t("sy.signIn")}</span>
      </a>
    );
  }
  const Icon = status === "syncing" ? RefreshCw : status === "offline" || status === "error" ? CloudOff : Cloud;
  const label = status === "syncing" ? t("sy.syncing") : status === "offline" ? t("sy.offline") : status === "error" ? t("sy.error") : t("sy.on");
  return (
    <span className="mt-2 inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-faint">
      <span className="inline-flex items-center gap-1.5"><Icon className={clsx("size-3.5", status === "syncing" && "animate-spin", status === "synced" && "text-pass")} /> {label}</span>
      {space?.shared && (
        <span className="inline-flex items-center gap-1 rounded-full border border-signal/40 bg-signal/10 px-2 py-0.5 text-signal-ink">
          <Users className="size-3" /> {t("sy.shared")} · {t("sy.members", { n: space.members ?? 2 })}
        </span>
      )}
    </span>
  );
}

/** Inside the program editor: invite family members, see and remove them, or leave. */
export function ProgramShare({ space, onLeft }: { space: Space; onLeft: () => void }) {
  const { t } = useT();
  const { session } = useAuth();
  const me = session?.user.id;
  const [list, setList] = useState<Person[] | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!session || space.id === MAIN) return;
    let alive = true;
    void people(space.id).then((p) => alive && setList(p)).catch(() => alive && setList([]));
    return () => { alive = false; };
  }, [session, space.id]);

  if (space.id === MAIN) return <p className="mt-4 rounded-xl bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-ink-dim">{t("sy.mainNoShare")}</p>;
  if (!supabaseConfigured) return null;
  if (!session) {
    return (
      <a href={`/login?next=${encodeURIComponent("/#recent")}`} className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-3.5 py-3 text-[13px] text-ink-dim hover:text-ink">
        <Users className="size-4 shrink-0 text-signal-ink" /> {t("sy.signInShare")}
      </a>
    );
  }

  const owner = space.owner !== false;
  const invite = async () => {
    setBusy(true); setErr("");
    try {
      const url = await createInvite(space.id);
      setLink(url);
      setBusy(false);
      // Phones: the share sheet (Viber, WhatsApp, SMS…). Desktop: copy the link.
      if (navigator.share && matchMedia("(pointer: coarse)").matches) void navigator.share({ title: space.name, text: t("sy.joinTitle"), url }).catch(() => {});
      else { await navigator.clipboard?.writeText(url).catch(() => {}); setCopied(true); }
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 rounded-2xl border border-line bg-canvas p-4">
      <div className="flex items-center gap-2 text-[14px] font-medium text-ink"><Users className="size-4 text-signal-ink" /> {t("sy.share")}</div>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-dim">{t("sy.shareHint")}</p>

      <div className="mt-3 font-mono text-[10px] tracking-[0.12em] text-ink-faint">{t("sy.people").toUpperCase()}</div>
      <ul className="mt-1.5 flex flex-col gap-1">
        {list === null ? (
          <li className="flex items-center gap-2 py-1.5 text-[13px] text-ink-faint"><Loader2 className="size-4 animate-spin" /></li>
        ) : list.map((p) => (
          <li key={p.user_id} className="flex items-center gap-2.5 rounded-xl px-1 py-1.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-signal/20 font-display text-[12px] font-bold text-signal-ink">{p.name?.[0]?.toUpperCase() ?? "?"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] text-ink">{p.name}{p.user_id === me && <span className="text-ink-faint"> · {t("sy.you")}</span>}</span>
              <span className="block truncate text-[11px] text-ink-faint">{p.role === "owner" ? t("sy.owner") : p.email}</span>
            </span>
            {owner && p.user_id !== me && (
              <button
                onClick={async () => { if (!confirm(t("sy.removeQ", { x: p.name }))) return; await removePerson(space.id, p.user_id).catch(() => {}); setList((l) => l?.filter((x) => x.user_id !== p.user_id) ?? null); }}
                aria-label={t("sy.remove")}
                className="flex size-8 items-center justify-center rounded-full text-ink-faint hover:bg-fail/10 hover:text-fail"
              ><X className="size-4" /></button>
            )}
          </li>
        ))}
      </ul>

      <button onClick={invite} disabled={busy} className="btn-signal mt-3 !h-11 w-full !rounded-xl text-[14px]">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} {t("sy.invite")}
      </button>
      {link && (
        <div className="mt-2.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-line bg-panel p-1 pl-3">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-dim">{link}</span>
            <button onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); }} aria-label={t("sy.copy")} className="flex size-8 items-center justify-center rounded-lg bg-panel-2 text-ink">
              {copied ? <Check className="size-4 text-pass" /> : <Copy className="size-4" />}
            </button>
          </div>
          {copied && <p className="mt-1.5 text-[12px] text-ink-dim">{t("sy.inviteMade")}</p>}
        </div>
      )}
      {err && <p className="mt-2 text-[12px] text-fail">{err}</p>}

      {!owner && (
        <button
          onClick={async () => { if (!confirm(t("sy.leaveQ", { x: space.name }))) return; await leaveProgram(space.id).catch(() => {}); onLeft(); }}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl text-[13px] text-fail hover:bg-fail/10"
        ><LogOut className="size-4" /> {t("sy.leave")}</button>
      )}
    </div>
  );
}
