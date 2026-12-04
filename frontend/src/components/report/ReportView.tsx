"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, CircleX, Download, FileText, Link2, Loader2, Printer, Repeat2,
  PenLine, Save, ScanBarcode, Settings2, Trash2, X,
} from "lucide-react";
import { LogoMark } from "@/components/brand/LogoMark";
import { useAuth } from "@/lib/auth";
import { MAIN, allSpaces, collections, localizeCols, useCollections, type Space } from "@/lib/collections";
import { SpaceSwitcher } from "@/components/scanner/RecentScans";
import { localeOf, useT } from "@/lib/i18n";
import {
  basketScore, byVerdict, conclusion, findSwap, itemScore, report, reportCount, scoreTier, toCsv, useReport,
  type ReportDraft, type ReportItem,
} from "@/lib/report";
import { ruleText } from "@/lib/ruleText";
import { supabase, supabaseConfigured } from "@/lib/supabase";

/** A category as the report shows it: the user's own categories from Recent scans. */
type Cat = { id: string; name: string; color: string };
import { trafficLights, type Band } from "@/lib/traffic";
import type { Status } from "@/lib/types";

const ICON = { PASS: CircleCheck, WARN: CircleAlert, FAIL: CircleX } as const;
const TONE = { PASS: "text-pass", WARN: "text-warn", FAIL: "text-fail" } as const;
const BAND_CELL: Record<Band, string> = {
  LOW: "bg-pass/12 text-pass",
  MEDIUM: "bg-warn/12 text-warn",
  HIGH: "bg-fail/12 text-fail",
};
const NUM = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("sr-RS", { maximumFractionDigits: 1 }));

type Saved = ReportDraft & { id: string; created_at: string; owner?: string };
interface PrintOpts { images: boolean; reasons: boolean; swaps: boolean; compact: boolean }

/**
 * Report of several products: basket score, conclusion (buy / limit / avoid),
 * smart swaps, traffic-light table. Draft lives on the device; signed-in users
 * save it. Saved reports open read-only (`?id=`). Print-ready (A4, page numbers).
 */
export function ReportView() {
  const { t, lang } = useT();
  const router = useRouter();
  const draft = useReport();
  const { session, account } = useAuth();
  const { collections: rawCols, meta, spaces: userSpaces, active: activeRaw } = useCollections();
  const categories = useMemo<Cat[]>(() => localizeCols(rawCols, t), [rawCols, t]);
  const spaces = useMemo(() => allSpaces(userSpaces, t), [userSpaces, t]);
  const active = spaces.some((x) => x.id === activeRaw) ? activeRaw! : MAIN;
  const program = spaces.find((x) => x.id === active)!;
  const [saved, setSaved] = useState<Saved | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedId, setSavedId] = useState<string | null>(null);
  const [today, setToday] = useState<Date | null>(null);
  const [group, setGroup] = useState<"verdict" | "category">("verdict");
  const [opts, setOpts] = useState<PrintOpts>({ images: true, reasons: true, swaps: true, compact: false });
  const [swapping, setSwapping] = useState<{ done: number; total: number } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the date is client-only (prerender-safe)
    setToday(new Date());
    const id = new URLSearchParams(location.search).get("id");
    if (!id || !supabaseConfigured) return;
    setLoadingSaved(true);
    void (async () => {
      const sb = supabase();
      const { data } = await sb.from("reports").select("id,title,note,items,rules,created_at,owner_id").eq("id", id).maybeSingle();
      if (data) {
        const { data: o } = await sb.from("app_users").select("display_name,email").eq("id", data.owner_id).maybeSingle();
        setSaved({ ...(data as unknown as Saved), owner: o?.display_name ?? o?.email ?? undefined });
      }
      setLoadingSaved(false);
    })();
  }, []);

  const readOnly = !!saved;
  const doc = saved ?? draft;
  const items = useMemo(() => [...doc.items].sort(byVerdict), [doc.items]);
  const c = useMemo(() => conclusion(items, t), [items, t]);
  const score = basketScore(items);
  const cats = useMemo(() => new Map(categories.map((x) => [x.id, x])), [categories]);
  /** Live category from Recent scans (by the scan's hash); frozen copy in saved reports. */
  const catOf = (it: ReportItem): Cat | undefined => {
    if (readOnly) return it.cat ? { id: it.cat.name, ...it.cat } : undefined;
    const id = (it.hash ? meta[it.hash]?.col : undefined) ?? it.col ?? undefined;
    return id ? cats.get(id) : undefined;
  };
  const setCat = (it: ReportItem, id: string) => {
    if (it.hash) collections.setMeta([it.hash], { col: id || undefined });
    else report.setCol(it.key, id || null);
  };
  const when = saved ? new Date(saved.created_at) : today;
  const date = when?.toLocaleDateString(localeOf(lang), { day: "numeric", month: "long", year: "numeric" });
  const title = doc.title || (!readOnly && active !== MAIN ? program.name : t("rep.untitled"));
  const swapsFound = items.filter((i) => i.swap);
  const swappable = items.filter((i) => i.status !== "PASS" && i.barcode && i.swap === undefined);

  const groups = useMemo(() => {
    if (group === "verdict") return [{ key: "all", label: "", items }];
    const by = new Map<string, ReportItem[]>();
    for (const it of items) {
      const k = catOf(it)?.id ?? "none";
      by.set(k, [...(by.get(k) ?? []), it]);
    }
    return [...by.entries()]
      .map(([k, list]) => { const c0 = k === "none" ? undefined : catOf(list[0]); return { key: k, label: c0?.name ?? t("rep.noCategory"), color: c0?.color, items: list }; })
      .sort((a, b) => (a.key === "none" ? 1 : b.key === "none" ? -1 : a.label.localeCompare(b.label)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catOf reads cats/meta/readOnly
  }, [group, items, cats, meta, readOnly, t]);

  const runSwaps = async () => {
    const rules = draft.rules;
    if (!rules || !swappable.length) return;
    setSwapping({ done: 0, total: swappable.length });
    for (const [i, it] of swappable.entries()) {
      const swap = await findSwap(it, rules).catch(() => null);
      report.setSwap(it.key, swap);
      setSwapping({ done: i + 1, total: swappable.length });
    }
    setSwapping(null);
  };

  const save = async () => {
    if (!session) { router.push("/login?next=/report"); return; }
    setStatus("saving");
    const text = [
      c.headline,
      c.buy.length ? `${t("rep.buy")}: ${c.buy.join(", ")}` : "",
      c.limit.length ? `${t("rep.limit")}: ${c.limit.join(" · ")}` : "",
      c.avoid.length ? `${t("rep.avoid")}: ${c.avoid.join(" · ")}` : "",
      c.issues,
    ].filter(Boolean).join("\n");
    const { data, error } = await supabase()
      .from("reports")
      .insert({ title, note: draft.note || null, conclusion: text, items: draft.items.map((it) => { const k = catOf(it); return { ...it, cat: k ? { name: k.name, color: k.color } : null }; }), rules: draft.rules })
      .select("id")
      .single();
    if (error || !data) { setStatus("error"); return; }
    setSavedId(data.id);
    setStatus("saved");
  };

  const exportCsv = () => {
    const csv = toCsv(items, t, (it) => catOf(it)?.name ?? "");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${title.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "labellens"}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const copyLink = async () => {
    const id = saved?.id ?? savedId;
    if (!id) return;
    await navigator.clipboard.writeText(`${location.origin}/report?id=${id}`).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (loadingSaved) return <div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-ink-faint" /></div>;

  if (!items.length) return <EmptyReport bar={!readOnly && spaces.length > 1 ? <ProgramBar spaces={spaces} active={active} /> : null} />;

  return (
    <div className={clsx("mx-auto max-w-5xl px-4 pb-40 pt-24 sm:px-5 md:px-8 md:pt-28 print:max-w-none print:p-0", opts.compact && "report-compact")}>
      {/* ── toolbar ── */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <span className="hidden font-mono text-[11px] tracking-[0.14em] text-ink-faint sm:inline">{readOnly ? t("rep.savedReport") : t("rep.draft")}</span>
        <div className="flex flex-wrap items-center gap-2">
          <IconBtn onClick={exportCsv} label={t("rep.csv")}><Download className="size-4" /></IconBtn>
          {(saved || savedId) && <IconBtn onClick={copyLink} label={copied ? t("act.copied") : t("rep.copyLink")}>{copied ? <Check className="size-4 text-pass" /> : <Link2 className="size-4" />}</IconBtn>}
          {!readOnly && <IconBtn onClick={() => { if (confirm(t("rep.clearQ"))) report.clear(); }} label={t("rep.clear")}><Trash2 className="size-4" /></IconBtn>}
          {!readOnly && supabaseConfigured && (
            <button onClick={save} disabled={status === "saving" || status === "saved"} className="btn-ghost !h-10 !w-10 !px-0 text-[14px] sm:!w-auto sm:!px-4">
              {status === "saving" ? <Loader2 className="size-4 animate-spin" /> : status === "saved" ? <Check className="size-4 text-pass" /> : <Save className="size-4" />}
              <span className="hidden sm:inline">{status === "saved" ? t("rep.saved") : session ? t("rep.save") : t("rep.loginToSave")}</span>
            </button>
          )}
          {readOnly && (
            <button onClick={() => { report.load({ title: doc.title, note: doc.note ?? "", items: doc.items, rules: doc.rules }); setSaved(null); router.replace("/report"); }} className="btn-ghost !h-10 !px-4 text-[14px]">
              {t("rep.copyToDraft")}
            </button>
          )}
          <PrintMenu opts={opts} setOpts={setOpts} />
        </div>
      </div>
      {!readOnly && spaces.length > 1 && <div className="mb-5 print:hidden"><ProgramBar spaces={spaces} active={active} /></div>}
      {status === "saved" && savedId && (
        <p className="mb-6 rounded-xl border border-pass/40 bg-pass/10 px-4 py-3 text-[14px] text-ink print:hidden">
          {t("rep.savedNote")} <a className="underline underline-offset-4" href={`/report?id=${savedId}`}>{t("rep.open")}</a> · <a className="underline underline-offset-4" href="/reports">{t("nav.reports")}</a>
        </p>
      )}
      {status === "error" && <p className="mb-6 rounded-xl border border-fail/40 bg-fail/5 px-4 py-3 text-[14px] text-ink print:hidden">{t("rep.saveError")}</p>}

      {/* ── paper ── */}
      <article className="report-paper relative overflow-hidden rounded-[1.5rem] border border-line bg-panel p-5 sm:p-6 md:p-10 print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0">
        {/* brand band: soft glow on screen, solid stripe + logo on paper */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_70%_100%_at_15%_0%,rgb(160_241_16/0.16),transparent_70%)] print:hidden" />
        <div className="print-band mb-6 hidden items-center justify-between rounded-2xl bg-[#0f1113] px-6 py-5 text-white print:flex">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-xl bg-[#a0f110] text-[#0f1113]"><LogoMark size={28} /></span>
            <div>
              <div className="text-[20px] font-bold tracking-[-0.02em]">LabelLens<span className="text-[#a0f110]">.</span></div>
              <div className="font-mono text-[9px] tracking-[0.2em] text-white/60">{t("rep.kicker")}</div>
            </div>
          </div>
          <div className="text-right font-mono text-[10px] leading-relaxed text-white/70">
            <div>{date}</div>
            <div>{t("rep.products")}: {items.length}</div>
          </div>
        </div>
        <div aria-hidden className="mb-6 hidden h-1.5 rounded-full bg-[linear-gradient(90deg,#a0f110,#22c55e_40%,#f59e0b_70%,#ef4444)] print:block" />
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint print:hidden">
              <LogoMark size={18} /> LABELLENS · {t("rep.kicker")}
            </div>
            {readOnly ? (
              <h1 className="mt-3 font-display text-3xl font-bold tracking-[-0.03em] text-ink md:text-4xl">{title}</h1>
            ) : (
              <>
                <label className="group mt-4 block print:hidden">
                  <span className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] text-ink-faint transition-colors group-focus-within:text-signal-ink">
                    <PenLine className="size-3.5" /> {t("rep.titleLabel").toUpperCase()}
                  </span>
                  <span className="relative mt-1.5 flex items-center">
                    <input
                      value={draft.title}
                      onChange={(e) => report.patch({ title: e.target.value.slice(0, 120) })}
                      placeholder={active !== MAIN ? program.name : t("rep.titlePh")}
                      className="peer w-full border-b-2 border-dashed border-line-strong bg-transparent pb-2 pr-8 font-display text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink transition-colors placeholder:font-medium placeholder:text-ink-faint/70 hover:border-ink-faint focus:border-solid focus:border-signal focus:outline-none sm:text-3xl md:text-4xl"
                    />
                    {draft.title && (
                      <button type="button" onClick={() => report.patch({ title: "" })} aria-label={t("rep.clear")} className="absolute right-0 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-faint opacity-0 transition hover:bg-panel-2 hover:text-ink group-hover:opacity-100 peer-focus:opacity-100">
                        <X className="size-4" />
                      </button>
                    )}
                  </span>
                </label>
                <h1 className="hidden font-display text-[30px] font-bold tracking-[-0.03em] print:block">{title}</h1>
              </>
            )}
          </div>
          <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-canvas/60 px-4 py-3 text-[13px] sm:w-auto sm:bg-transparent sm:p-0 print:w-auto print:bg-transparent print:p-0">
            <dt className="text-ink-faint">{t("rep.date")}</dt><dd className="text-ink">{date}</dd>
            <dt className="text-ink-faint">{t("rep.products")}</dt><dd className="text-ink num">{items.length}</dd>
            {(saved?.owner || account) && (<><dt className="text-ink-faint">{t("rep.author")}</dt><dd className="text-ink">{saved?.owner ?? account?.display_name ?? account?.email}</dd></>)}
          </dl>
        </header>

        {/* ── score + verdict mix ── */}
        <section className="break-inside-avoid grid items-center gap-6 border-b border-line py-7 md:grid-cols-[auto_1fr] print:grid-cols-[auto_1fr]">
          <ScoreRing value={score} label={t(`rep.tier.${scoreTier(score)}`)} />
          <div>
            <h2 className="font-mono text-[11px] tracking-[0.14em] text-signal-ink">{t("rep.conclusion")}</h2>
            <p className="mt-2 text-[17px] leading-relaxed text-ink">{c.headline} {c.issues}</p>
            <MixBar items={items} />
          </div>
        </section>

        <section className="break-inside-avoid border-b border-line py-7">
          <div className="grid gap-3 sm:grid-cols-3 md:gap-4 print:grid-cols-3">
            <Bucket status="PASS" title={t("rep.buy")} lines={c.buy} empty={t("rep.none")} />
            <Bucket status="WARN" title={t("rep.limit")} lines={c.limit} empty={t("rep.none")} />
            <Bucket status="FAIL" title={t("rep.avoid")} lines={c.avoid} empty={t("rep.none")} />
          </div>

          {/* smart swaps */}
          {(swapsFound.length > 0 || (!readOnly && swappable.length > 0)) && (
            <div className={clsx("mt-5 rounded-2xl border border-signal/40 bg-signal/[0.06] p-4", (!opts.swaps || swapsFound.length === 0) && "print:hidden")}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[14px] font-medium text-ink"><Repeat2 className="size-4 text-signal-ink" /> {t("rep.swaps")}</span>
                {!readOnly && swappable.length > 0 && (
                  <span className="print:hidden"><button onClick={runSwaps} disabled={!!swapping || !draft.rules} className="btn-signal h-9 px-4 text-[13px] print:hidden">
                    {swapping ? <Loader2 className="size-4 animate-spin" /> : <Repeat2 className="size-4" />}
                    {swapping ? t("rep.swapping", { d: swapping.done, n: swapping.total }) : t("rep.findSwaps", { n: swappable.length })}
                  </button></span>
                )}
              </div>
              {swapsFound.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {swapsFound.map((i) => (
                    <li key={i.key} className="flex flex-wrap items-center gap-2 text-[14px]">
                      <span className="text-ink-dim line-through decoration-fail/60">{i.name}</span>
                      <ArrowRight className="size-4 text-signal-ink" />
                      <span className="font-medium text-ink">{i.swap!.name}</span>
                      <span className={clsx("font-mono text-[11px]", TONE[i.swap!.status])}>{t(`rep.s.${i.swap!.status}`)}</span>
                      {i.swap!.nutriscore && <span className="font-mono text-[11px] text-ink-faint">Nutri-Score {i.swap!.nutriscore.toUpperCase()}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[13px] text-ink-dim">{t("rep.swapsHint")}</p>
              )}
              {items.some((i) => i.swap === null) && <p className="mt-2 text-[12px] text-ink-faint">{t("rep.noSwap")}</p>}
            </div>
          )}
        </section>

        {/* ── products ── */}
        <section className="py-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-mono text-[11px] tracking-[0.14em] text-ink-faint">{t("rep.details")}</h2>
            <div className="flex rounded-full border border-line bg-canvas p-0.5 text-[12px] print:hidden" role="tablist">
              {(["verdict", "category"] as const).map((g) => (
                <button key={g} role="tab" aria-selected={group === g} onClick={() => setGroup(g)} className={clsx("relative rounded-full px-3 py-1 transition-colors", group === g ? "text-carbon" : "text-ink-dim hover:text-ink")}>
                  {group === g && <motion.span layoutId="rep-group" className="absolute inset-0 -z-0 rounded-full bg-signal" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{t(`rep.by.${g}`)}</span>
                </button>
              ))}
            </div>
          </div>
          <ul className="space-y-3 md:hidden print:hidden">
            {groups.map((g) => (
              <li key={g.key}>
                {group === "category" && (
                  <div className="mb-2 mt-4 flex items-center gap-2 font-mono text-[11px] tracking-[0.1em] text-ink">
                    <span className="size-2.5 rounded-full" style={{ background: "color" in g && g.color ? g.color : "var(--line-strong)" }} />
                    {g.label.toUpperCase()} · {g.items.length}
                  </div>
                )}
                <ul className="space-y-3">
                  {g.items.map((it) => <MobileItem key={it.key} it={it} readOnly={readOnly} categories={categories} cat={catOf(it)} onCat={setCat} />)}
                </ul>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block print:block">
            <table className="w-full min-w-[680px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-line text-left font-mono text-[10px] tracking-[0.1em] text-ink-faint">
                  <th className="py-2 pr-3 font-normal">{t("rep.colProduct")}</th>
                  <th className="py-2 pr-3 font-normal">{t("rep.colCategory")}</th>
                  <th className="px-1 py-2 text-center font-normal">{t("nut.sugarG").toUpperCase()}</th>
                  <th className="px-1 py-2 text-center font-normal">{t("nut.saltG").toUpperCase()}</th>
                  <th className="px-1 py-2 text-center font-normal">{t("nut.fatG").toUpperCase()}</th>
                  <th className="px-1 py-2 text-center font-normal">{t("nut.saturatedFatG").toUpperCase()}</th>
                  <th className="py-2 pl-3 pr-3 font-normal">{t("rep.colScore")}</th>
                  {!readOnly && <th className="w-8 print:hidden" />}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.key}>
                  {group === "category" && (
                    <tr className="break-inside-avoid">
                      <td colSpan={8} className="pb-1 pt-5">
                        <span className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.1em] text-ink">
                          <span className="size-2.5 rounded-full" style={{ background: "color" in g && g.color ? g.color : "var(--line-strong)" }} />
                          {g.label.toUpperCase()} · {g.items.length} · {basketScore(g.items)}/100
                        </span>
                      </td>
                    </tr>
                  )}
                  {g.items.map((it) => <Row key={it.key} it={it} readOnly={readOnly} categories={categories} cat={catOf(it)} onCat={setCat} opts={opts} />)}
                </tbody>
              ))}
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-faint">
            <span>{t("rep.per100")}</span>
            <span className="flex items-center gap-2">
              {(["LOW", "MEDIUM", "HIGH"] as const).map((b) => <span key={b} className={clsx("rounded px-1.5 py-0.5 font-mono", BAND_CELL[b])}>{t(`band.${b}`)}</span>)}
              <span>UK FSA</span>
            </span>
          </div>
        </section>

        {(!readOnly || doc.note) && (
          <section className={clsx("break-inside-avoid border-t border-line pt-6", !doc.note && "print:hidden")}>
            <h2 className="mb-2 font-mono text-[11px] tracking-[0.14em] text-ink-faint">{t("rep.note")}</h2>
            {readOnly ? (
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{doc.note}</p>
            ) : (
              <>
                <textarea value={draft.note} onChange={(e) => report.patch({ note: e.target.value.slice(0, 4000) })} rows={3} placeholder={t("rep.notePh")} className="w-full resize-y rounded-xl border border-line bg-canvas p-3 text-[14px] text-ink placeholder:text-ink-faint focus:border-signal focus:outline-none print:hidden" />
                {draft.note && <p className="hidden whitespace-pre-wrap text-[14px] print:block">{draft.note}</p>}
              </>
            )}
          </section>
        )}

        <footer className="mt-8 border-t border-line pt-4 text-[11px] leading-relaxed text-ink-faint">
          {t("rep.disclaimer")}
          <div className="mt-3 hidden items-center justify-between font-mono text-[9px] tracking-[0.14em] print:flex">
            <span className="flex items-center gap-1.5"><LogoMark size={12} /> LABELLENS · {t("rep.printedFrom")}</span>
            <span>ll-three-tau.vercel.app</span>
          </div>
        </footer>
      </article>
    </div>
  );
}

function EmptyReport({ bar }: { bar?: React.ReactNode }) {
  const { t } = useT();
  const steps = [
    { icon: ScanBarcode, k: "rep.how1" },
    { icon: FileText, k: "rep.how2" },
    { icon: Printer, k: "rep.how3" },
  ] as const;
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-5 pb-32 pt-28 text-center">
      {bar && <div className="mb-8">{bar}</div>}
      <span className="flex size-16 items-center justify-center rounded-2xl border border-line bg-panel"><FileText className="size-7 text-signal-ink" /></span>
      <h1 className="mt-6 font-display text-4xl font-bold tracking-[-0.035em] text-ink">{t("rep.emptyTitle")}</h1>
      <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-dim">{t("rep.emptyBody")}</p>
      <ol className="mt-9 grid w-full gap-3 sm:grid-cols-3">
        {steps.map(({ icon: Icon, k }, i) => (
          <motion.li key={k} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.1, duration: 0.6 }} className="spot p-4 text-left">
            <span className="font-mono text-[11px] text-signal-ink">0{i + 1}</span>
            <Icon className="mt-2 size-5 text-ink" />
            <p className="mt-2 text-[13px] leading-snug text-ink-dim">{t(k)}</p>
          </motion.li>
        ))}
      </ol>
      <Link href="/?scan=1" className="btn-signal mt-9"><ScanBarcode className="size-4" /> {t("dock.scan")}</Link>
    </div>
  );
}

function IconBtn({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className="flex size-10 items-center justify-center rounded-full border border-line bg-[var(--glass)] text-ink-dim transition hover:border-line-strong hover:text-ink">
      {children}
    </button>
  );
}

function PrintMenu({ opts, setOpts }: { opts: PrintOpts; setOpts: (o: PrintOpts) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const keys = ["images", "reasons", "swaps", "compact"] as const;
  return (
    <div ref={ref} className="relative">
      {/* one lime pill: print on the left, its settings on the right */}
      <div className="flex h-10 items-stretch overflow-hidden rounded-full bg-signal text-carbon shadow-[0_10px_30px_-12px_rgb(110_170_0/0.7)]">
        <button onClick={() => window.print()} className="flex items-center gap-2 pl-4 pr-3.5 text-[14px] font-medium transition hover:bg-black/5">
          <Printer className="size-4" /> {t("rep.print")}
        </button>
        <span aria-hidden className="my-2 w-px bg-carbon/20" />
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label={t("rep.printOpts")} title={t("rep.printOpts")} className={clsx("flex items-center gap-1 pl-2.5 pr-3 transition hover:bg-black/5", open && "bg-black/10")}>
          <Settings2 className="size-4" />
          <ChevronDown className={clsx("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="absolute right-0 top-12 z-30 w-64 origin-top-right rounded-2xl border border-line bg-panel p-3 shadow-[0_20px_60px_-20px_rgb(0_0_0/0.4)]"
          >
            <div className="mb-2 px-1 font-mono text-[10px] tracking-[0.12em] text-ink-faint">{t("rep.printOpts").toUpperCase()}</div>
            {keys.map((k) => (
              <label key={k} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2 py-2 text-[14px] text-ink hover:bg-panel-2">
                {t(`rep.opt.${k}`)}
                <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} className="size-4 accent-[var(--color-signal-ink)]" />
              </label>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Animated ring: basket score 0–100. */
function ScoreRing({ value, label }: { value: number; label: string }) {
  const r = 46, c = 2 * Math.PI * r;
  const color = value >= 80 ? "var(--pass)" : value >= 60 ? "var(--signal-ink)" : value >= 40 ? "var(--warn)" : "var(--fail)";
  return (
    <div className="relative mx-auto size-36 shrink-0 md:mx-0">
      <svg viewBox="0 0 110 110" className="size-full -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" stroke="rgb(128 128 128 / 0.22)" strokeWidth="8" />
        <motion.circle
          cx="55" cy="55" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-4xl font-bold tracking-[-0.04em] text-ink num">{value}</span>
        <span className="mt-0.5 font-mono text-[10px] tracking-[0.1em] text-ink-faint">{label.toUpperCase()}</span>
      </div>
    </div>
  );
}

/** Share of products per verdict as one stacked bar. */
function MixBar({ items }: { items: ReportItem[] }) {
  const { t } = useT();
  const n = { PASS: 0, WARN: 0, FAIL: 0 } as Record<Status, number>;
  for (const i of items) n[i.status]++;
  const color = { PASS: "bg-pass", WARN: "bg-warn", FAIL: "bg-fail" } as const;
  return (
    <div className="mt-4">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-line">
        {(["PASS", "WARN", "FAIL"] as const).map((s) => n[s] > 0 && (
          <motion.div key={s} className={color[s]} initial={{ width: 0 }} animate={{ width: `${(n[s] / items.length) * 100}%` }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]">
        {(["PASS", "WARN", "FAIL"] as const).map((s) => <span key={s} className={TONE[s]}>{n[s]} · {t(`rep.s.${s}`)}</span>)}
      </div>
    </div>
  );
}

function Bucket({ status, title, lines, empty }: { status: Status; title: string; lines: string[]; empty: string }) {
  const Icon = ICON[status];
  return (
    <div className="rounded-2xl border border-line bg-canvas p-4">
      <div className={clsx("flex items-center gap-2 text-[13px] font-medium", TONE[status])}><Icon className="size-4" /> {title} <span className="ml-auto font-mono text-ink-faint">{lines.length}</span></div>
      {lines.length ? (
        <ul className="mt-2 space-y-1.5 text-[13px] leading-snug text-ink">
          {lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      ) : <p className="mt-2 text-[13px] text-ink-faint">{empty}</p>}
    </div>
  );
}

function Row({ it, readOnly, categories, cat, onCat, opts }: { it: ReportItem; readOnly: boolean; categories: Cat[]; cat?: Cat; onCat: (it: ReportItem, id: string) => void; opts: PrintOpts }) {
  const { t } = useT();
  const Icon = ICON[it.status];
  const reasons = [...new Set(it.hits.map((h) => ruleText(h, t)))];
  const bands = Object.fromEntries(trafficLights(it.nutrition).map((x) => [x.key, x.band]));
  const s = itemScore(it);
  const cell = (key: "sugarG" | "saltG" | "fatG" | "saturatedFatG") => (
    <td className="px-1 py-3 text-center">
      <span className={clsx("inline-block min-w-12 rounded-md px-1.5 py-1 font-mono num", bands[key] ? BAND_CELL[bands[key] as Band] : "text-ink-faint")}>{NUM(it.nutrition[key])}</span>
    </td>
  );
  return (
    <tr className="report-row break-inside-avoid border-b border-line align-top">
      <td className="py-3 pr-3">
        <div className="flex items-start gap-3">
          {it.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={it.imageUrl} alt="" className={clsx("report-img size-10 shrink-0 rounded-lg border border-line bg-white object-contain", !opts.images && "print:hidden")} />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-medium text-ink"><Icon className={clsx("size-4 shrink-0", TONE[it.status])} /> {it.name}</div>
            <div className="text-[11px] text-ink-faint">{[it.brand, it.barcode, it.nutriscore && `Nutri-Score ${it.nutriscore.toUpperCase()}`, it.nova && `NOVA ${it.nova}`].filter(Boolean).join(" · ")}</div>
            {reasons.length > 0 && <div className={clsx("report-reasons mt-1 text-[12px] leading-snug text-ink-dim", !opts.reasons && "print:hidden")}>{reasons.join(" · ")}</div>}
            {it.swap && <div className={clsx("mt-1 flex items-center gap-1 text-[12px] text-signal-ink", !opts.swaps && "print:hidden")}><Repeat2 className="size-3.5" /> {t("rep.swapTo")} {it.swap.name}</div>}
          </div>
        </div>
      </td>
      <td className="py-3 pr-3">
        {readOnly ? (
          cat ? <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: cat.color }} />{cat.name}</span> : <span className="text-ink-faint">—</span>
        ) : (
          <>
            <select
              value={cat?.id ?? ""}
              onChange={(e) => onCat(it, e.target.value)}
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
      {cell("sugarG")}
      {cell("saltG")}
      {cell("fatG")}
      {cell("saturatedFatG")}
      <td className="py-3 pl-3 pr-3">
        <div className="flex items-center gap-2">
          <span className={clsx("w-7 text-right font-mono text-[13px] font-medium num", TONE[it.status])}>{s}</span>
          <span className="h-1.5 w-14 overflow-hidden rounded-full bg-line">
            <span className={clsx("block h-full rounded-full", it.status === "PASS" ? "bg-pass" : it.status === "WARN" ? "bg-warn" : "bg-fail")} style={{ width: `${s}%` }} />
          </span>
        </div>
      </td>
      {!readOnly && (
        <td className="py-3 print:hidden">
          <button onClick={() => report.remove(it.key)} aria-label={t("rp.remove", { x: it.name })} className="text-ink-faint hover:text-fail"><X className="size-4" /></button>
        </td>
      )}
    </tr>
  );
}

/** Phone layout of one product: a card instead of a wide table row. */
function MobileItem({ it, readOnly, categories, cat, onCat }: { it: ReportItem; readOnly: boolean; categories: Cat[]; cat?: Cat; onCat: (it: ReportItem, id: string) => void }) {
  const { t } = useT();
  const Icon = ICON[it.status];
  const reasons = [...new Set(it.hits.map((h) => ruleText(h, t)))];
  const bands = Object.fromEntries(trafficLights(it.nutrition).map((x) => [x.key, x.band]));
  const s = itemScore(it);
  const keys = ["sugarG", "saltG", "fatG", "saturatedFatG"] as const;
  return (
    <li className="rounded-2xl border border-line bg-canvas p-4">
      <div className="flex items-start gap-3">
        {it.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={it.imageUrl} alt="" className="size-14 shrink-0 rounded-xl border border-line bg-white object-contain" />
        ) : <span className="size-14 shrink-0 rounded-xl border border-line bg-panel-2" />}
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-medium leading-snug text-ink">{it.name}</div>
          <div className="mt-0.5 truncate text-[11px] text-ink-faint">{[it.brand, it.nutriscore && `Nutri-Score ${it.nutriscore.toUpperCase()}`].filter(Boolean).join(" · ")}</div>
          <div className={clsx("mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium", TONE[it.status])}><Icon className="size-3.5" /> {t(`rep.s.${it.status}`)}</div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className={clsx("font-display text-2xl font-bold num", TONE[it.status])}>{s}</span>
          {!readOnly && <button onClick={() => report.remove(it.key)} aria-label={t("rp.remove", { x: it.name })} className="text-ink-faint hover:text-fail"><X className="size-4" /></button>}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {keys.map((k) => (
          <div key={k} className={clsx("rounded-lg px-1 py-1.5 text-center", bands[k] ? BAND_CELL[bands[k] as Band] : "bg-panel-2 text-ink-faint")}>
            <div className="font-mono text-[13px] font-medium num">{NUM(it.nutrition[k])}</div>
            <div className="truncate text-[9px] uppercase tracking-[0.06em] opacity-80">{t(`nut.${k}`)}</div>
          </div>
        ))}
      </div>
      {reasons.length > 0 && <p className="mt-2.5 text-[12px] leading-snug text-ink-dim">{reasons.join(" · ")}</p>}
      {it.swap && <p className="mt-1.5 flex items-center gap-1 text-[12px] text-signal-ink"><Repeat2 className="size-3.5" /> {t("rep.swapTo")} {it.swap.name}</p>}
      {readOnly ? (
        cat && <p className="mt-2 flex items-center gap-1.5 text-[12px] text-ink-dim"><span className="size-2 rounded-full" style={{ background: cat.color }} />{cat.name}</p>
      ) : (
        <select
          value={cat?.id ?? ""}
          onChange={(e) => onCat(it, e.target.value)}
          className="mt-3 h-10 w-full rounded-xl border border-line bg-panel px-3 text-[13px] text-ink"
          aria-label={t("rep.colCategory")}
        >
          <option value="">{t("rep.noCategory")}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )}
    </li>
  );
}

/** Which program's report is open; switching it switches the whole page. */
function ProgramBar({ spaces, active }: { spaces: Space[]; active: string }) {
  const counts = new Map(spaces.map((x) => [x.id, reportCount(x.id)])); // cheap, always current
  return <SpaceSwitcher spaces={spaces} active={active} counts={counts} onSwitch={(id) => collections.switchSpace(id)} />;
}
