"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, ExternalLink, FilePlus2, GitCompareArrows, Share2 } from "lucide-react";
import { itemKey, report, useReport } from "@/lib/report";
import { allSpaces, collections, localizeCols, spaceOf, useCollections } from "@/lib/collections";
import { useT } from "@/lib/i18n";
import { teaspoons, trafficLights, type Band } from "@/lib/traffic";
import type { Grade } from "@/lib/nutriscore";
import type { ProductMeta, RuleProfile, ScanView } from "@/lib/types";

const NUTRI: Record<string, string> = { a: "#038141", b: "#85bb2f", c: "#fecb02", d: "#ee8100", e: "#e63e11" };
const BAND: Record<Band, string> = {
  LOW: "border-pass/40 bg-pass/10 text-pass",
  MEDIUM: "border-warn/40 bg-warn/10 text-warn",
  HIGH: "border-fail/40 bg-fail/10 text-fail",
};

export function ProductHeader({ product, grade }: { product: ProductMeta; grade: { grade: Grade; estimated: boolean } | null }) {
  const { t } = useT();
  return (
    <div className="mt-5 flex items-center gap-4">
      {product.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt="" className="size-16 shrink-0 rounded-xl border border-line bg-white object-contain p-1" />
      )}
      <div className="min-w-0 space-y-2">
        {product.brand && <div className="truncate text-[13px] text-ink-dim">{product.brand}</div>}
        <div className="flex flex-wrap items-center gap-2">
          {grade && <NutriScore {...grade} />}
          {product.nova && (
            <span title={t("ins.nova")} className={clsx("rounded-md border px-2 py-0.5 font-mono text-[11px]", product.nova === 4 ? "border-fail/40 text-fail" : product.nova === 3 ? "border-warn/40 text-warn" : "border-pass/40 text-pass")}>
              NOVA {product.nova}{product.nova === 4 ? ` · ${t("ins.upf")}` : ""}
            </span>
          )}
          <span className="font-mono text-[11px] text-ink-faint num">{product.barcode}</span>
        </div>
      </div>
    </div>
  );
}

/** The A–E Nutri-Score strip; an estimate from the label is marked as such. */
export function NutriScore({ grade, estimated }: { grade: Grade; estimated: boolean }) {
  const { t } = useT();
  const label = `Nutri-Score ${grade.toUpperCase()}${estimated ? ` (${t("ns.est")})` : ""}`;
  return (
    <span className="inline-flex items-center gap-1.5" title={estimated ? t("ns.estHint") : label} aria-label={label}>
      <span className="inline-flex items-center overflow-hidden rounded-lg border border-line bg-white p-0.5">
        <span className="px-1.5 font-display text-[10px] font-bold tracking-[0.04em] text-[#555]">NUTRI-SCORE</span>
        {"abcde".split("").map((g, i) => (
          <span
            key={g}
            className={clsx(
              "flex items-center justify-center font-display font-bold uppercase text-white transition-all",
              g === grade ? "z-10 -my-0.5 h-8 w-7 rounded-md text-[17px] shadow-[0_0_0_2px_white]" : "h-6 w-5 text-[11px] opacity-50",
              i === 0 && g !== grade && "rounded-l-md", i === 4 && g !== grade && "rounded-r-md",
            )}
            style={{ background: NUTRI[g] }}
          >
            {g}
          </span>
        ))}
      </span>
      {estimated && <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">{t("ns.est")}</span>}
    </span>
  );
}

/** Front-of-pack traffic lights + sugar per serving in teaspoons: the two things people actually read. */
export function AtAGlance({ scan }: { scan: ScanView }) {
  const { t } = useT();
  const lights = trafficLights(scan.nutrition);
  const servingG = scan.product?.servingG;
  const sugar = scan.nutrition.sugarG;
  const perServing = servingG && sugar != null ? (sugar * servingG) / 100 : null;
  return (
    <div className="mt-6">
      <div className="grid grid-cols-4 gap-2">
        {lights.map((l) => (
          <div key={l.key} className={clsx("rounded-xl border px-2 py-2 text-center", l.band ? BAND[l.band] : "border-line text-ink-faint")}>
            <div className="truncate text-[11px] text-ink-dim">{t(`nut.${l.key}`)}</div>
            <div className="mt-0.5 font-mono text-[14px] font-medium num">{l.value == null ? "n/a" : `${l.value.toFixed(1)}g`}</div>
            <div className="font-mono text-[9px] tracking-[0.12em]">{l.band ? t(`band.${l.band}`) : "—"}</div>
          </div>
        ))}
      </div>
      {perServing != null && perServing > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[14px] text-ink-dim">
          <span aria-hidden className="tracking-[-0.1em]">{"▪".repeat(Math.min(12, Math.max(1, Math.round(teaspoons(perServing)))))}</span>
          <span>{t("ins.serving", { s: scan.product?.servingSize ?? `${servingG} g`, g: perServing.toFixed(1), t: teaspoons(perServing).toFixed(1) })}</span>
        </p>
      )}
      <p className="mt-2 font-mono text-[10px] tracking-[0.08em] text-ink-faint">{t("ins.bands")}</p>
    </div>
  );
}

export function VerdictActions({ scan, rules, explanation, inCompare, onCompare }: { scan: ScanView; rules?: RuleProfile; explanation: string; inCompare: boolean; onCompare?: () => void }) {
  const [shared, setShared] = useState(false);
  const { t } = useT();
  const draft = useReport();
  const inReport = draft.items.some((i) => i.key === itemKey(scan));
  const [full, setFull] = useState(false);
  const addToReport = () => {
    if (!rules) return;
    if (inReport) { report.remove(itemKey(scan)); return; }
    setFull(!report.add(scan, rules));
  };
  const share = async () => {
    const text = `${t("act.shareText", { name: scan.productName ?? "", status: scan.status ?? "" })}\n${explanation}`;
    const url = scan.product ? `${location.origin}/?barcode=${scan.product.barcode}` : location.origin;
    try {
      if (navigator.share) await navigator.share({ title: "LabelLens verdict", text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setShared(true);
        window.setTimeout(() => setShared(false), 1800);
      }
    } catch { /* user cancelled */ }
  };
  return (
    <div className="mt-6 flex flex-wrap gap-2">
      {rules && (
        <button onClick={addToReport} aria-pressed={inReport} className={clsx("btn-ghost h-10 px-4 text-[14px]", inReport && "!border-signal !bg-signal/15")}>
          {inReport ? <Check className="size-4" /> : <FilePlus2 className="size-4" />} {full ? t("act.reportFull") : inReport ? t("act.inReport") : t("act.addReport")}
        </button>
      )}
      {inReport && <a href="/report" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] text-signal-ink underline-offset-4 hover:underline">{t("act.openReport", { n: draft.items.length })}</a>}
      {onCompare && (
        <button onClick={onCompare} aria-pressed={inCompare} className={clsx("btn-ghost h-10 px-4 text-[14px]", inCompare && "!border-signal !bg-signal/15")}>
          {inCompare ? <Check className="size-4" /> : <GitCompareArrows className="size-4" />} {inCompare ? t("act.inCompare") : t("act.compare")}
        </button>
      )}
      <button onClick={share} className="btn-ghost h-10 px-4 text-[14px]">
        {shared ? <Check className="size-4" /> : <Share2 className="size-4" />} {shared ? t("act.copied") : t("act.share")}
      </button>
      <Categorize hash={scan.clientHash} />
      {scan.product && (
        <a href={scan.product.offUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[13px] text-ink-dim transition hover:text-ink">
          {t("act.source")} <ExternalLink className="size-3.5" />
        </a>
      )}
    </div>
  );
}

/** Which program the product is in and its category: the same ones as in Recent scans and the report. */
function Categorize({ hash }: { hash?: string }) {
  const { t } = useT();
  const { collections: rawCols, meta, spaces } = useCollections();
  if (!hash) return null;
  const m = meta[hash];
  const program = allSpaces(spaces, t).find((x) => x.id === spaceOf(m));
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5 pt-2 text-[12px]">
      {program && (
        <span className="mr-1 inline-flex items-center gap-1.5 text-ink-faint">
          <span className="size-2 rounded-full" style={{ background: program.color }} /> {t("act.inProgram", { p: program.name })} ·
        </span>
      )}
      <span className="text-ink-faint">{t("act.category")}:</span>
      {localizeCols(rawCols, t).map((c) => {
        const on = m?.col === c.id;
        return (
          <button
            key={c.id}
            aria-pressed={on}
            onClick={() => collections.setMeta([hash], { col: on ? undefined : c.id })}
            className={clsx("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 transition", on ? "border-signal bg-signal/15 text-ink" : "border-line text-ink-dim hover:text-ink")}
          >
            <span className="size-2 rounded-full" style={{ background: c.color }} /> {c.name}
          </button>
        );
      })}
    </div>
  );
}
