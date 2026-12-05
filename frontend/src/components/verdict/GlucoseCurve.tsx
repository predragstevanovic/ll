"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Activity } from "lucide-react";
import { useT } from "@/lib/i18n";
import { MINUTES, glucoseCurve, type GlucoseCurve as Curve } from "@/lib/glucose";
import { nutrition, productName, type Alternative } from "@/lib/off";
import type { ScanView } from "@/lib/types";

const W = 640, H = 240, L = 40, R = 16, T = 16, B = 30;
const POST_MEAL_LIMIT = 7.8;

/** "What this does to your blood sugar": an animated estimate, next to the best swap. */
export function GlucoseCurve({ scan, alternative }: { scan: ScanView; alternative?: Alternative }) {
  const { t } = useT();
  const [hover, setHover] = useState<number | null>(null);
  const product = scan.subject?.kind === "off" ? scan.subject.product : undefined;
  const drink = !!product?.categories_tags?.some((c) => c.includes("beverages") || c.includes("drinks"));
  const portion = scan.product?.servingG ?? 100;
  const mine = useMemo(() => glucoseCurve(scan.nutrition, portion, drink), [scan.nutrition, portion, drink]);
  const alt = useMemo(() => {
    if (!alternative) return null;
    const p = alternative.product;
    const c = glucoseCurve(nutrition(p), Number(p.serving_quantity) || portion, p.categories_tags?.some((x) => x.includes("beverages")) ?? false);
    return c ? { curve: c, name: productName(p) } : null;
  }, [alternative, portion]);
  if (!mine || mine.carbsG < 1) return null;

  const top = Math.max(9, ...mine.points.map((p) => p.mmol + 0.6), ...(alt?.curve.points.map((p) => p.mmol + 0.6) ?? []));
  const bottom = 4;
  const x = (m: number) => L + (m / MINUTES) * (W - L - R);
  const y = (v: number) => T + (1 - (v - bottom) / (top - bottom)) * (H - T - B);
  const path = (c: Curve) => c.points.map((p, i) => `${i ? "L" : "M"}${x(p.min).toFixed(1)},${y(p.mmol).toFixed(1)}`).join("");
  const idx = hover == null ? null : Math.round(hover / 3);
  const band = { low: "text-pass", medium: "text-warn", high: "text-fail" }[mine.band];

  return (
    <section data-reveal className="spot mt-5 p-6 md:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint"><Activity className="size-3.5 text-signal-ink" /> {t("gl.title").toUpperCase()}</h3>
        <span className="text-[12px] text-ink-faint">{t("gl.portion", { g: portion, c: mine.carbsG })}</span>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-[1fr_15rem]">
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" role="img" aria-label={t("gl.aria", { p: mine.peak, m: mine.peakMin })}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const m = (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * MINUTES;
              setHover(m < 0 || m > MINUTES ? null : m);
            }}
            onPointerLeave={() => setHover(null)}>
            {[4, 5, 6, 7, 8, 9, 10, 11, 12].filter((v) => v <= top).map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-line" strokeWidth={1} />
                <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-ink-faint font-mono text-[10px]">{v}</text>
              </g>
            ))}
            <line x1={L} x2={W - R} y1={y(POST_MEAL_LIMIT)} y2={y(POST_MEAL_LIMIT)} className="stroke-ink-faint" strokeDasharray="5 4" strokeWidth={1.5} />
            <text x={W - R} y={y(POST_MEAL_LIMIT) - 6} textAnchor="end" className="fill-ink-faint text-[10px]">{t("gl.limit")}</text>
            {[0, 30, 60, 90, 120, 150, 180].map((m) => (
              <text key={m} x={x(m)} y={H - 8} textAnchor="middle" className="fill-ink-faint font-mono text-[10px]">{m}′</text>
            ))}
            {alt && <path d={path(alt.curve)} fill="none" className="stroke-pass" strokeWidth={2} pathLength={1} style={{ strokeDasharray: 1, animation: "gl-draw 1.4s 0.3s ease-out both" }} />}
            <path d={`${path(mine)}L${x(MINUTES)},${y(bottom)}L${x(0)},${y(bottom)}Z`} className={clsx(mine.band === "high" ? "fill-fail/10" : mine.band === "medium" ? "fill-warn/10" : "fill-pass/10")} style={{ animation: "gl-fade 1.2s ease-out both" }} />
            <path d={path(mine)} fill="none" className="stroke-ink" strokeWidth={2.5} pathLength={1} style={{ strokeDasharray: 1, animation: "gl-draw 1.2s ease-out both" }} />
            {idx != null && mine.points[idx] && (
              <g>
                <line x1={x(mine.points[idx].min)} x2={x(mine.points[idx].min)} y1={T} y2={H - B} className="stroke-ink-faint" strokeWidth={1} />
                <circle cx={x(mine.points[idx].min)} cy={y(mine.points[idx].mmol)} r={4.5} className="fill-ink stroke-panel" strokeWidth={2} />
                {alt?.curve.points[idx] && <circle cx={x(alt.curve.points[idx].min)} cy={y(alt.curve.points[idx].mmol)} r={4.5} className="fill-pass stroke-panel" strokeWidth={2} />}
              </g>
            )}
          </svg>
          {idx != null && mine.points[idx] && (
            <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px] shadow-lg" style={{ left: `clamp(0px, calc(${(x(mine.points[idx].min) / W) * 100}% - 60px), calc(100% - 140px))` }}>
              <div className="font-medium text-ink">{t("gl.after", { m: mine.points[idx].min })}</div>
              <div className="text-ink-dim">{t("gl.this")}: <b className="text-ink num">{mine.points[idx].mmol.toFixed(1)}</b> mmol/L</div>
              {alt?.curve.points[idx] && <div className="text-ink-dim">{t("gl.swap")}: <b className="text-ink num">{alt.curve.points[idx].mmol.toFixed(1)}</b> mmol/L</div>}
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-ink-dim">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-ink" /> {scan.productName || t("gl.this")}</span>
            {alt && <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-pass" /> {t("gl.swap")}: {alt.name}</span>}
          </div>
        </div>
        <div className="space-y-3 text-[14px]">
          <div>
            <div className="text-[12px] text-ink-faint">{t("gl.peak")}</div>
            <div className="font-display text-3xl font-bold tracking-[-0.03em] text-ink num">+{mine.peak.toFixed(1)} <span className="text-[14px] font-normal text-ink-dim">mmol/L</span></div>
            <div className="text-[13px] text-ink-dim">{t("gl.peakAt", { m: mine.peakMin })}</div>
          </div>
          <div className="flex gap-5">
            <div><div className="text-[12px] text-ink-faint">{t("gl.load")}</div><div className={clsx("font-medium num", band)}>{mine.gl} · {t(`gl.band.${mine.band}`)}</div></div>
            <div><div className="text-[12px] text-ink-faint">{t("gl.gi")}</div><div className="font-medium text-ink num">~{mine.gi}</div></div>
          </div>
          {alt && alt.curve.peak < mine.peak && (
            <p className="rounded-xl bg-pass/10 px-3 py-2 text-[13px] text-ink">{t("gl.better", { n: Math.round((1 - alt.curve.peak / mine.peak) * 100) })}</p>
          )}
          <p className="text-[11px] leading-relaxed text-ink-faint">{t("gl.note")}</p>
        </div>
      </div>
    </section>
  );
}
