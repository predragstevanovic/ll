"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import type { Phase } from "@/hooks/useLabelLens";
import type { ScanView } from "@/lib/types";

const STAGES = [
  { id: "L1", label: "L1 IndexedDB", desc: "dHash + rule version, on device" },
  { id: "GUARDRAIL", label: "Input guardrail", desc: "magic bytes, size, injection filter" },
  { id: "L2_EXTRACT", label: "L2 extract cache", desc: "Redis · extract:{dHash}" },
  { id: "VISION_EXTRACTION", label: "Vision extraction", desc: "structured JSON + field confidence" },
  { id: "HITL_GATE", label: "HITL gate", desc: "confidence < 0.82 → human confirms" },
  { id: "HYBRID_RAG", label: "Hybrid RAG", desc: "additive knowledge · Supabase" },
  { id: "RULE_ENGINE", label: "Rule engine", desc: "deterministic PASS / WARN / FAIL" },
  { id: "SYNTHESIS", label: "Grounded synthesis", desc: "query router → fast or reasoning" },
  { id: "L2_VERDICT", label: "L2 verdict cache", desc: "verdict:{item}:rv:{n}:pv:{p}" },
] as const;

type StageState = { state: "idle" | "active" | "done" | "skipped" | "hold"; outcome?: string; ms?: number };

export function PipelineVisualizer({ phase, scan }: { phase: Phase; scan: ScanView | null }) {
  const [tick, setTick] = useState(0);
  const running = phase === "analyzing" || phase === "preparing" || phase === "confirming";

  useEffect(() => {
    if (!running) return; // parent remounts this component per phase, so tick starts at 0
    const id = window.setInterval(() => setTick((t) => t + 1), 420);
    return () => window.clearInterval(id);
  }, [running]);

  const states = computeStates(phase, scan, tick);

  return (
    <ol className="relative">
      {STAGES.map((stage, i) => {
        const st = states[stage.id] ?? { state: "idle" };
        return (
          <li key={stage.id} className="relative grid grid-cols-[28px_1fr_auto] items-start gap-3 pb-4 last:pb-0">
            {i < STAGES.length - 1 && (
              <span className={clsx("absolute left-[13px] top-6 h-[calc(100%-12px)] w-px", st.state === "done" ? "bg-signal/50" : "bg-line")} />
            )}
            <span
              className={clsx(
                "relative z-10 mt-0.5 flex size-[27px] items-center justify-center border font-mono text-[10px] num",
                st.state === "done" && "border-signal bg-signal text-carbon",
                st.state === "active" && "border-signal text-signal-ink",
                st.state === "hold" && "border-warn bg-warn text-carbon",
                st.state === "skipped" && "border-line text-ink-faint",
                st.state === "idle" && "border-line text-ink-faint",
              )}
            >
              {st.state === "active" && <span className="absolute inset-0 animate-ping border border-signal" />}
              {String(i + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0">
              <div className={clsx("text-[14px]", st.state === "idle" || st.state === "skipped" ? "text-ink-faint" : "text-ink")}>
                {stage.label}
              </div>
              <div className="truncate font-mono text-[11px] text-ink-faint">{st.outcome ?? stage.desc}</div>
            </div>
            <span className="mt-0.5 font-mono text-[11px] text-ink-faint num">
              {st.state === "skipped" ? "skip" : st.ms != null ? `${st.ms}ms` : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function computeStates(phase: Phase, scan: ScanView | null, tick: number): Record<string, StageState> {
  const out: Record<string, StageState> = {};

  if (phase === "preparing") {
    out.L1 = { state: "active", outcome: "compress · dHash · lookup" };
    return out;
  }
  if (phase === "analyzing" || phase === "confirming") {
    out.L1 = { state: "done", outcome: phase === "confirming" ? "—" : "MISS", ms: 0 };
    const seq = ["GUARDRAIL", "L2_EXTRACT", "VISION_EXTRACTION", "HYBRID_RAG", "RULE_ENGINE", "SYNTHESIS"];
    seq.forEach((id, i) => {
      out[id] = i < Math.min(tick, seq.length - 1) ? { state: "done" } : i === Math.min(tick, seq.length - 1) ? { state: "active" } : { state: "idle" };
    });
    return out;
  }
  if (!scan) return out;

  if (scan.source === "L1") {
    out.L1 = { state: "done", outcome: "HIT · rendered from device", ms: 0 };
    for (const s of STAGES.slice(1)) out[s.id] = { state: "skipped", outcome: "not needed — zero network" };
    return out;
  }

  out.L1 = { state: "done", outcome: scan.source === "DEMO" ? "demo sample" : "MISS", ms: 0 };
  for (const s of STAGES.slice(1)) out[s.id] = { state: "skipped" };
  for (const step of scan.trace.steps) {
    out[step.name] = { state: step.name === "HITL_GATE" && step.outcome.startsWith("PENDING") ? "hold" : "done", outcome: step.outcome, ms: step.ms };
  }
  if (scan.state === "PENDING_VERIFICATION") {
    for (const id of ["HYBRID_RAG", "RULE_ENGINE", "SYNTHESIS", "L2_VERDICT"]) out[id] = { state: "idle", outcome: "waiting for confirmation" };
  }
  return out;
}
