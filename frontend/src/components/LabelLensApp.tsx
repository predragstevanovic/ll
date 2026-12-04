"use client";

import { RotateCcw } from "lucide-react";
import { useLabelLens } from "@/hooks/useLabelLens";
import { ErrorBoundary } from "./ErrorBoundary";
import { CaptureZone } from "./scanner/CaptureZone";
import { HitlVerificationModal } from "./scanner/HitlVerificationModal";
import { RecentScans } from "./scanner/RecentScans";
import { RulesPanel } from "./scanner/RulesPanel";
import { SectionHeader } from "./sections/SectionHeader";
import { PipelineVisualizer } from "./telemetry/PipelineVisualizer";
import { TelemetryPanel } from "./telemetry/TelemetryPanel";
import { VerdictPanel } from "./verdict/VerdictPanel";

export function LabelLensApp() {
  const ll = useLabelLens();
  const pending = ll.phase === "pending" || (ll.phase === "confirming" && ll.scan?.state === "PENDING_VERIFICATION");

  return (
    <>
      <section id="scanner" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="01" label="Live scanner" title="Scan. Your rules decide.">
          The photo is compressed and fingerprinted on your device first. If you have scanned it before with the same rules,
          the result opens instantly without a request.
        </SectionHeader>
        <div data-reveal className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <ErrorBoundary label="Scanner">
            <div className="flex flex-col gap-4">
              <CaptureZone phase={ll.phase} upload={ll.upload} onFile={ll.scanFile} onDemo={ll.runDemo} apiConfigured={ll.apiConfigured} />
              {ll.error && (
                <div role="alert" className="flex items-start justify-between gap-4 rounded-2xl border border-fail/40 bg-fail/5 px-5 py-3">
                  <div>
                    <div className="font-mono text-[11px] tracking-[0.12em] text-fail">{ll.error.code}</div>
                    <p className="mt-1 text-[14px] text-ink">{ll.error.message}</p>
                  </div>
                  <button onClick={ll.reset} className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-ink-dim hover:text-ink">
                    <RotateCcw className="size-3.5" /> RESET
                  </button>
                </div>
              )}
            </div>
          </ErrorBoundary>
          <div className="flex flex-col gap-5">
            <ErrorBoundary label="Rules"><RulesPanel rules={ll.rules} onChange={ll.setRules} /></ErrorBoundary>
            <ErrorBoundary label="History"><RecentScans scans={ll.recent} onOpen={ll.openRecent} /></ErrorBoundary>
          </div>
        </div>
      </section>

      <section id="verdict" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="02" label="Deterministic verdict" title="Hard rules first. Then the why.">
          Each rule that fired shows the measured value and your limit. The explanation only uses additive sources it can cite.
        </SectionHeader>
        <ErrorBoundary label="Verdict">
          {ll.scan?.state === "COMPLETE" ? (
            <VerdictPanel scan={ll.scan} />
          ) : (
            <div className="flex min-h-56 items-center justify-center rounded-[1.25rem] border border-dashed border-line-strong bg-panel/40 p-10 text-center">
              <p className="max-w-sm font-mono text-[12px] leading-relaxed tracking-[0.08em] text-ink-faint">
                {pending ? "AWAITING HUMAN VERIFICATION · CONFIRM THE HIGHLIGHTED VALUES" : "NO VERDICT YET · SCAN A LABEL OR TRY THE DEMO"}
              </p>
            </div>
          )}
        </ErrorBoundary>
      </section>

      <section id="telemetry" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="03" label="Architecture & telemetry" title="See exactly what each scan cost.">
          Each stage, cache decision, model route, token count and dollar estimate is recorded with its rule and prompt
          version, so you can trace every verdict back to how it was made.
        </SectionHeader>
        <div data-reveal className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
          <ErrorBoundary label="Pipeline">
            <div className="spot p-6">
              <div className="mb-6 font-mono text-[11px] tracking-[0.12em] text-ink-faint">PIPELINE · LIVE</div>
              <PipelineVisualizer key={ll.phase} phase={ll.phase} scan={ll.scan} />
            </div>
          </ErrorBoundary>
          <ErrorBoundary label="Telemetry"><TelemetryPanel scan={ll.scan} /></ErrorBoundary>
        </div>
      </section>

      {ll.scan && (
        <HitlVerificationModal
          key={ll.scan.scanId}
          open={pending}
          nutrition={ll.scan.nutrition}
          confidence={ll.scan.confidence}
          busy={ll.phase === "confirming"}
          onConfirm={ll.confirm}
        />
      )}
    </>
  );
}
