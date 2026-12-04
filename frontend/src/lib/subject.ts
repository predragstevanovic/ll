import { demoScan } from "./demo";
import { manualToScan, type ManualEntry } from "./manual";
import { offToScan, type OffProduct } from "./off";
import type { RuleProfile, ScanView } from "./types";

/** The input behind a verdict. Kept so changing a rule re-runs the engine instantly, on the device. */
export type Subject =
  | { kind: "off"; product: OffProduct; fetchMs: number }
  | { kind: "manual"; entry: ManualEntry }
  | { kind: "demo" };

export function evaluateSubject(subject: Subject, rules: RuleProfile, prev?: Partial<ScanView>): ScanView {
  const base =
    subject.kind === "off" ? offToScan(subject.product, rules, subject.fetchMs)
    : subject.kind === "manual" ? manualToScan(subject.entry, rules)
    : demoScan(rules);
  return {
    ...base,
    scanId: prev?.scanId ?? base.scanId,
    source: subject.kind === "off" ? "OFF" : subject.kind === "manual" ? "MANUAL" : "DEMO",
    clientHash: subject.kind === "off" ? `ean:${subject.product.code}` : subject.kind === "manual" ? `manual:${base.productName}` : "demo",
    thumbnail: subject.kind === "off" ? base.product?.imageUrl ?? undefined : undefined,
    savedAt: prev?.savedAt ?? Date.now(),
    subject,
  };
}

export function subjectKey(s: Subject) {
  return s.kind === "off" ? `ean:${s.product.code}` : s.kind === "manual" ? `manual:${s.entry.name}:${JSON.stringify(s.entry.nutrition)}` : "demo";
}
