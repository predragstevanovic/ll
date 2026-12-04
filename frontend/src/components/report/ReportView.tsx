"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, CircleAlert, CircleCheck, CircleX, FileText, Loader2, Printer, Save, ScanBarcode, Trash2, X } from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { useAuth } from "@/lib/auth";
import { useCategories } from "@/lib/categories";
import { useT } from "@/lib/i18n";
import { byVerdict, conclusion, report, useReport, type ReportDraft, type ReportItem } from "@/lib/report";
import { ruleText } from "@/lib/ruleText";
import { supabase, supabaseConfigured } from "@/lib/supabase";
import type { Status } from "@/lib/types";

const ICON = { PASS: CircleCheck, WARN: CircleAlert, FAIL: CircleX } as const;
const TONE = { PASS: "text-pass", WARN: "text-warn", FAIL: "text-fail" } as const;
const NUM = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("sr-RS", { maximumFractionDigits: 1 }));

/**
 * Report of several products with a conclusion: what fits, what to limit,
 * what to avoid. The draft lives on the device; signed-in users save it to
 * the database. Saved reports open read-only (`?id=`). Print-ready (A4).
 */
export function ReportView() {
  const { t, lang } = useT();
  const router = useRouter();
  const draft = useReport();
  const { session, account } = useAuth();
  const { items: categories } = useCategories();
  const [saved, setSaved] = useState<(ReportDraft & { id: string; created_at: string; owner?: string }) | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [today, setToday] = useState<Date | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the date is client-only (prerender-safe)
  useEffect(() => setToday(new Date()), []);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id");
    if (!id || !supabaseConfigured) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once from the URL
    setLoadingSaved(true);
    void (async () => {
      const sb = supabase();
      const { data } = await sb.from("reports").select("id,title,note,items,rules,created_at,owner_id").eq("id", id).maybeSingle();
      if (data) {
        const { data: o } = await sb.from("app_users").select("display_name,email").eq("id", data.owner_id).maybeSingle();
        setSaved({ ...(data as unknown as ReportDraft & { id: string; created_at: string }), owner: o?.display_name ?? o?.email ?? undefined });
      }
      setLoadingSaved(false);
    })();
  }, []);

  const readOnly = !!saved;
  const doc = saved ?? draft;
  const items = useMemo(() => [...doc.items].sort(byVerdict), [doc.items]);
  const c = useMemo(() => conclusion(items, t), [items, t]);
  const cats = new Map(categories.map((x) => [x.id, x]));
  const when = saved ? new Date(saved.created_at) : today;
  const date = when?.toLocaleDateString(lang === "sr" ? "sr-Latn-RS" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
  const title = doc.title || t("rep.untitled");

  const save = async () => {
    if (!session) { router.push("/login?next=/report"); return; }
    setStatus("saving");
    const text = [c.headline, c.buy.length ? `${t("rep.buy")}: ${c.buy.join(", ")}` : "", c.limit.length ? `${t("rep.limit")}: ${c.limit.join(" · ")}` : "", c.avoid.length ? `${t("rep.avoid")}: ${c.avoid.join(" · ")}` : "", c.issues].filter(Boolean).join("\n");
    const { data, error } = await supabase()
      .from("reports")
      .insert({ title, note: draft.note || null, conclusion: text, items: draft.items, rules: draft.rules })
      .select("id")
      .single();
    if (error || !data) { setStatus("error"); return; }
    setSavedId(data.id);
    setStatus("saved");
  };

  if (loadingSaved) return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-ink-faint" /></div>;

  if (!items.length) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-5 text-center">
        <FileText className="size-10 text-ink-faint" />
        <h1 className="mt-5 font-display text-3xl font-bold tracking-[-0.03em] text-ink">{t("rep.emptyTitle")}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-dim">{t("rep.emptyBody")}</p>
        <Link href="/?scan=1" className="btn-signal mt-7"><ScanBarcode className="size-4" /> {t("dock.scan")}</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-5 pb-40 pt-28 md:px-8 print:max-w-none print:p-0">
      {/* toolbar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-faint">{readOnly ? t("rep.savedReport") : t("rep.draft")}</span>
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <>
              <button onClick={() => { if (confirm(t("rep.clearQ"))) report.clear(); }} className="btn-ghost h-10 px-4 text-[14px]"><Trash2 className="size-4" /> {t("rep.clear")}</button>
              {supabaseConfigured && (
                <button onClick={save} disabled={status === "saving" || status === "saved"} className="btn-ghost h-10 px-4 text-[14px]">
                  {status === "saving" ? <Loader2 className="size-4 animate-spin" /> : status === "saved" ? <Check className="size-4 text-pass" /> : <Save className="size-4" />}
                  {status === "saved" ? t("rep.saved") : session ? t("rep.save") : t("rep.loginToSave")}
                </button>
              )}
            </>
          )}
          {readOnly && <button onClick={() => { report.load({ title: doc.title, note: doc.note ?? "", items: doc.items, rules: doc.rules }); router.push("/report"); location.reload(); }} className="btn-ghost h-10 px-4 text-[14px]">{t("rep.copyToDraft")}</button>}
          <button onClick={() => window.print()} className="btn-signal h-10 px-5 text-[14px]"><Printer className="size-4" /> {t("rep.print")}</button>
        </div>
      </div>
      {status === "saved" && savedId && (
        <p className="mb-6 rounded-xl border border-pass/40 bg-pass/10 px-4 py-3 text-[14px] text-ink print:hidden">
          {t("rep.savedNote")} <a className="underline underline-offset-4" href={`/report?id=${savedId}`}>{t("rep.open")}</a> · <a className="underline underline-offset-4" href="/reports">{t("nav.reports")}</a>
        </p>
      )}
      {status === "error" && <p className="mb-6 rounded-xl border border-fail/40 bg-fail/5 px-4 py-3 text-[14px] text-ink print:hidden">{t("rep.saveError")}</p>}

      {/* paper */}
      <article className="report-paper rounded-[1.25rem] border border-line bg-panel p-6 md:p-10 print:rounded-none print:border-0 print:bg-white print:p-0 print:text-black">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6 print:border-black/20">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint print:text-black/60">
              <LogoMark size={18} /> LABELLENS · {t("rep.kicker")}
            </div>
            {readOnly ? (
              <h1 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-ink print:text-black md:text-4xl">{title}</h1>
            ) : (
              <input
                value={draft.title}
                onChange={(e) => report.patch({ title: e.target.value.slice(0, 120) })}
                placeholder={t("rep.titlePh")}
                className="mt-3 w-full bg-transparent font-display text-3xl font-bold tracking-[-0.03em] text-ink placeholder:text-ink-faint focus:outline-none print:hidden md:text-4xl"
              />
            )}
            {!readOnly && <h1 className="mt-3 hidden font-display text-3xl font-bold print:block">{title}</h1>}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-[13px]">
            <dt className="text-ink-faint print:text-black/60">{t("rep.date")}</dt><dd className="text-ink print:text-black">{date}</dd>
            <dt className="text-ink-faint print:text-black/60">{t("rep.products")}</dt><dd className="text-ink num print:text-black">{items.length}</dd>
            {(saved?.owner || account) && (<><dt className="text-ink-faint print:text-black/60">{t("rep.author")}</dt><dd className="text-ink print:text-black">{saved?.owner ?? account?.display_name ?? account?.email}</dd></>)}
          </dl>
        </header>

        {/* conclusion */}
        <section className="break-inside-avoid border-b border-line py-7 print:border-black/20">
          <h2 className="font-mono text-[11px] tracking-[0.14em] text-signal-ink print:text-black">{t("rep.conclusion")}</h2>
          <p className="mt-3 text-[17px] leading-relaxed text-ink print:text-black">{c.headline} {c.issues}</p>
          <div className="mt-5 grid gap-4 md:grid-cols-3 print:grid-cols-3">
            <Bucket status="PASS" title={t("rep.buy")} lines={c.buy} empty={t("rep.none")} />
            <Bucket status="WARN" title={t("rep.limit")} lines={c.limit} empty={t("rep.none")} />
            <Bucket status="FAIL" title={t("rep.avoid")} lines={c.avoid} empty={t("rep.none")} />
          </div>
        </section>

        {/* products */}
        <section className="py-7">
          <h2 className="mb-4 font-mono text-[11px] tracking-[0.14em] text-ink-faint print:text-black/60">{t("rep.details")}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-line text-left font-mono text-[10px] tracking-[0.1em] text-ink-faint print:border-black/30 print:text-black/60">
                  <th className="py-2 pr-3 font-normal">{t("rep.colProduct")}</th>
                  <th className="py-2 pr-3 font-normal">{t("rep.colCategory")}</th>
                  <th className="py-2 pr-3 text-right font-normal">{t("nut.sugarG").toUpperCase()}</th>
                  <th className="py-2 pr-3 text-right font-normal">{t("nut.saltG").toUpperCase()}</th>
                  <th className="py-2 pr-3 text-right font-normal">{t("nut.fatG").toUpperCase()}</th>
                  <th className="py-2 pr-3 text-right font-normal">{t("nut.saturatedFatG").toUpperCase()}</th>
                  <th className="py-2 pr-3 font-normal">{t("rep.colVerdict")}</th>
                  {!readOnly && <th className="w-8 print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {items.map((it) => <Row key={it.key} it={it} readOnly={readOnly} categories={categories} cat={it.categoryId != null ? cats.get(it.categoryId) : undefined} />)}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[11px] text-ink-faint print:text-black/50">{t("rep.per100")}</p>
        </section>

        {/* note */}
        {(!readOnly || doc.note) && (
          <section className="break-inside-avoid border-t border-line pt-6 print:border-black/20">
            <h2 className="mb-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint print:text-black/60">{t("rep.note")}</h2>
            {readOnly ? (
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink print:text-black">{doc.note}</p>
            ) : (
              <>
                <textarea value={draft.note} onChange={(e) => report.patch({ note: e.target.value.slice(0, 4000) })} rows={3} placeholder={t("rep.notePh")} className="w-full resize-y rounded-xl border border-line bg-canvas p-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none print:hidden" />
                {draft.note && <p className="hidden whitespace-pre-wrap text-[14px] print:block">{draft.note}</p>}
              </>
            )}
          </section>
        )}

        <footer className="mt-8 border-t border-line pt-4 text-[11px] leading-relaxed text-ink-faint print:border-black/20 print:text-black/50">{t("rep.disclaimer")}</footer>
      </article>
    </div>
  );
}

function Bucket({ status, title, lines, empty }: { status: Status; title: string; lines: string[]; empty: string }) {
  const Icon = ICON[status];
  return (
    <div className="rounded-2xl border border-line bg-canvas p-4 print:border-black/20 print:bg-white">
      <div className={clsx("flex items-center gap-2 text-[13px] font-medium", TONE[status])}><Icon className="size-4" /> {title} <span className="ml-auto font-mono text-ink-faint">{lines.length}</span></div>
      {lines.length ? (
        <ul className="mt-2 space-y-1.5 text-[13px] leading-snug text-ink print:text-black">
          {lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      ) : <p className="mt-2 text-[13px] text-ink-faint">{empty}</p>}
    </div>
  );
}

function Row({ it, readOnly, categories, cat }: { it: ReportItem; readOnly: boolean; categories: { id: number; name: string; color: string }[]; cat?: { name: string; color: string } }) {
  const { t } = useT();
  const Icon = ICON[it.status];
  const reasons = [...new Set(it.hits.map((h) => ruleText(h, t)))];
  return (
    <tr className="break-inside-avoid border-b border-line align-top print:border-black/15">
      <td className="py-3 pr-3">
        <div className="flex items-start gap-3">
          {it.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={it.imageUrl} alt="" className="size-10 shrink-0 rounded-lg border border-line bg-white object-contain" />
          )}
          <div className="min-w-0">
            <div className="font-medium text-ink print:text-black">{it.name}</div>
            <div className="text-[11px] text-ink-faint">{[it.brand, it.barcode, it.nutriscore && `Nutri-Score ${it.nutriscore.toUpperCase()}`, it.nova && `NOVA ${it.nova}`].filter(Boolean).join(" · ")}</div>
            {reasons.length > 0 && <div className="mt-1 text-[12px] leading-snug text-ink-dim print:text-black/70">{reasons.join(" · ")}</div>}
          </div>
        </div>
      </td>
      <td className="py-3 pr-3">
        {readOnly ? (
          cat ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: cat.color }} />{cat.name}</span> : <span className="text-ink-faint">—</span>
        ) : (
          <>
            <select
              value={it.categoryId ?? ""}
              onChange={(e) => report.setCategory(it.key, e.target.value ? Number(e.target.value) : null)}
              className="h-8 max-w-40 rounded-lg border border-line bg-canvas px-2 text-[12px] text-ink print:hidden"
              aria-label={t("rep.colCategory")}
            >
              <option value="">—</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span className="hidden print:inline">{cat?.name ?? "—"}</span>
          </>
        )}
      </td>
      <td className="py-3 pr-3 text-right font-mono num">{NUM(it.nutrition.sugarG)}</td>
      <td className="py-3 pr-3 text-right font-mono num">{NUM(it.nutrition.saltG)}</td>
      <td className="py-3 pr-3 text-right font-mono num">{NUM(it.nutrition.fatG)}</td>
      <td className="py-3 pr-3 text-right font-mono num">{NUM(it.nutrition.saturatedFatG)}</td>
      <td className={clsx("py-3 pr-3 font-mono text-[12px] font-medium", TONE[it.status])}>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icon className="size-4" /> {t(`rep.s.${it.status}`)}</span>
      </td>
      {!readOnly && (
        <td className="py-3 print:hidden">
          <button onClick={() => report.remove(it.key)} aria-label={t("rp.remove", { x: it.name })} className="text-ink-faint hover:text-fail"><X className="size-4" /></button>
        </td>
      )}
    </tr>
  );
}
