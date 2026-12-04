"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import clsx from "clsx";
import { Activity, Database, Server } from "lucide-react";
import { apiConfigured, fetchTelemetry } from "@/lib/api";
import type { ScanView, TelemetrySummary } from "@/lib/types";

export function TelemetryPanel({ scan }: { scan: ScanView | null }) {
  const t = scan?.trace;
  const l1 = scan?.source === "L1";

  return (
    <div className="grid gap-px overflow-hidden rounded-[1.25rem] border border-line bg-line">
      <div className="grid grid-cols-2 gap-px bg-line md:grid-cols-3">
        <Metric label="TOTAL LATENCY" value={l1 ? "<15 ms" : t ? `${t.totalMs.toLocaleString()} ms` : "—"} accent />
        <Metric label="ROUTE" value={l1 ? "L1_CACHE_HIT" : t?.route ?? "—"} sub={l1 ? "on device" : t?.routeReason} />
        <Metric label="MODEL" value={l1 ? "none" : t?.modelId ?? "—"} />
        <Metric label="CACHE" value={l1 ? "HIT_L1" : t?.cacheStatus ?? "—"} />
        <Metric label="TOKENS IN / OUT" value={t && !l1 ? `${t.promptTokens.toLocaleString()} / ${t.completionTokens.toLocaleString()}` : "0 / 0"} />
        <Metric label="COST THIS SCAN" value={t && !l1 ? `$${t.costUsd.toFixed(6)}` : "$0.000000"} sub="estimate · list price" />
      </div>

      <div className="bg-panel p-6">
        <div className="mb-4 font-mono text-[11px] tracking-[0.12em] text-ink-faint">LATENCY WATERFALL</div>
        <Waterfall scan={scan} />
      </div>

      <div className="bg-panel p-6">
        <div className="mb-4 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink-faint">
          <Database className="size-3.5" /> REDIS KEY INSPECTOR
        </div>
        <div className="space-y-2 font-mono text-[12px]">
          <KeyRow k={t?.imageHash ? `extract:${t.imageHash}` : "extract:{dHash}"} ttl="7d" />
          <KeyRow k={t?.itemHash ? `verdict:${t.itemHash.slice(0, 16)}…:rv:${t.ruleVersion}:pv:${t.promptVersion}` : "verdict:{itemHash}:rv:{n}:pv:{p}"} ttl="24h" />
          <KeyRow k={t?.itemHash ? `lock:verdict:${t.itemHash.slice(0, 16)}…` : "lock:{key}"} ttl="15s NX" />
        </div>
      </div>

      <GlobalCounters />
    </div>
  );
}

function Metric({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className="bg-panel p-5 transition-colors duration-300 hover:bg-panel-2">
      <div className="font-mono text-[10px] tracking-[0.14em] text-ink-faint">{label}</div>
      <div className={clsx("mt-2 truncate font-mono text-[17px] num", accent ? "text-signal-ink" : "text-ink")} title={value}>{value}</div>
      {sub && <div className="mt-1 truncate text-[12px] text-ink-faint" title={sub}>{sub}</div>}
    </div>
  );
}

function Waterfall({ scan }: { scan: ScanView | null }) {
  const { t: tr } = useT();
  if (!scan || scan.source === "L1") {
    return <p className="text-[14px] text-ink-faint">{scan ? tr("tl.fromDevice") : tr("tl.runScan")}</p>;
  }
  const t = scan.trace;
  const parts = [
    { label: "cache", ms: t.cacheMs, color: "bg-signal" },
    { label: "llm", ms: t.llmMs, color: "bg-ink" },
    { label: "db", ms: t.dbMs, color: "bg-ink-dim" },
  ];
  const total = Math.max(1, t.totalMs, parts.reduce((a, p) => a + p.ms, 0));
  let offset = 0;
  return (
    <div className="space-y-3">
      {parts.map((p) => {
        const left = (offset / total) * 100;
        const width = Math.max(0.6, (p.ms / total) * 100);
        offset += p.ms;
        return (
          <div key={p.label} className="grid grid-cols-[48px_1fr_72px] items-center gap-3">
            <span className="font-mono text-[11px] text-ink-dim">{p.label}</span>
            <div className="relative h-2 bg-line">
              <div className={clsx("absolute inset-y-0", p.color)} style={{ left: `${left}%`, width: `${width}%` }} />
            </div>
            <span className="text-right font-mono text-[11px] text-ink-dim num">{p.ms} ms</span>
          </div>
        );
      })}
    </div>
  );
}

function KeyRow({ k, ttl }: { k: string; ttl: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-line bg-canvas px-3 py-2 transition hover:border-signal/60">
      <span className="truncate text-ink-dim" title={k}>{k}</span>
      <span className="shrink-0 text-ink-faint">TTL {ttl}</span>
    </div>
  );
}

function GlobalCounters() {
  const [data, setData] = useState<TelemetrySummary | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    if (!apiConfigured) return;
    const ctrl = new AbortController();
    const load = () => fetchTelemetry(ctrl.signal).then((d) => { setData(d); setDown(false); }).catch(() => setDown(true));
    load();
    const id = window.setInterval(load, 15000);
    return () => { ctrl.abort(); window.clearInterval(id); };
  }, []);

  const c = data?.counters ?? {};
  const hits = (c["cache:HIT_EXTRACT"] ?? 0) + (c["cache:HIT_VERDICT"] ?? 0);
  const total = hits + (c["cache:MISS"] ?? 0);

  return (
    <div className="bg-panel p-6">
      <div className="mb-4 flex items-center justify-between font-mono text-[11px] tracking-[0.12em] text-ink-faint">
        <span className="flex items-center gap-2"><Activity className="size-3.5" /> FLEET · ALL USERS</span>
        <span className={clsx("flex items-center gap-1.5", !apiConfigured || down ? "text-warn" : "text-pass")}>
          <Server className="size-3.5" />
          {!apiConfigured ? "BACKEND NOT CONNECTED" : down ? "BACKEND UNREACHABLE" : `REDIS ${data?.redis ?? "…"}`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Counter label="scans" value={c.scans} />
        <Counter label="L2 hit rate" value={total ? `${Math.round((hits / total) * 100)}%` : "—"} />
        <Counter label="reasoning path" value={c["route:REASONING_PATH"]} />
        <Counter label="HITL confirmed" value={c["hitl:confirmed"]} />
      </div>
    </div>
  );
}

function Counter({ label, value }: { label: string; value?: number | string }) {
  return (
    <div>
      <div className="font-display text-3xl font-bold tracking-[-0.03em] text-ink num">{value ?? "—"}</div>
      <div className="mt-1 font-mono text-[11px] text-ink-faint">{label}</div>
    </div>
  );
}
