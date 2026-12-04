"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeLabel, apiConfigured, confirmScan } from "@/lib/api";
import { demoScan } from "@/lib/demo";
import { prepareImage } from "@/lib/image";
import * as l1 from "@/lib/l1-cache";
import { DEFAULT_RULES, withVersion } from "@/lib/rules";
import { ApiError, type NutritionFacts, type RuleProfile, type ScanView } from "@/lib/types";

export type Phase = "idle" | "preparing" | "analyzing" | "pending" | "confirming" | "done" | "error";

export interface UploadStats {
  bytesBefore: number;
  bytesAfter: number;
  preview: string;
}

/** Owns the scan lifecycle: L1 lookup → network → HITL gate → L1 write. */
export function useLabelLens() {
  const [rules, setRulesState] = useState<RuleProfile>(() => withVersion(DEFAULT_RULES));
  const [phase, setPhase] = useState<Phase>("idle");
  const [scan, setScan] = useState<ScanView | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [recent, setRecent] = useState<ScanView[]>([]);
  const [upload, setUpload] = useState<UploadStats | null>(null);
  const abort = useRef<AbortController | null>(null);
  const pendingMeta = useRef<{ clientHash: string; thumbnail?: string } | null>(null);

  useEffect(() => {
    l1.loadProfile().then((p) => p && setRulesState(withVersion(p))).catch(() => {});
    l1.recentScans().then(setRecent).catch(() => {});
  }, []);

  const setRules = useCallback((next: RuleProfile) => {
    const versioned = withVersion(next);
    setRulesState(versioned);
    l1.saveProfile(versioned).catch(() => {});
  }, []);

  // L1 is keyed by the *client* rule fingerprint: the key the next lookup will use.
  const remember = useCallback(async (view: ScanView, clientRuleVersion: number) => {
    if (view.state !== "COMPLETE") return;
    await l1.putScan(view, clientRuleVersion).catch(() => {});
    setRecent(await l1.recentScans().catch(() => []));
  }, []);

  const scanFile = useCallback(async (file: File, question: string) => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError(null);
    setPhase("preparing");

    try {
      const img = await prepareImage(file);
      setUpload({ bytesBefore: img.bytesBefore, bytesAfter: img.bytesAfter, preview: img.thumbnail });

      // L1: identical photo + identical rules → render instantly, zero network.
      if (!question.trim()) {
        const hit = await l1.getScan(img.dHash, rules.ruleVersion).catch(() => undefined);
        if (hit) {
          setScan({ ...hit, source: "L1" });
          setPhase("done");
          return;
        }
      }

      setPhase("analyzing");
      const res = await analyzeLabel(img.blob, rules, question, ctrl.signal);
      const view: ScanView = { ...res, source: "NETWORK", clientHash: img.dHash, thumbnail: img.thumbnail, savedAt: Date.now() };
      setScan(view);
      if (res.state === "PENDING_VERIFICATION") {
        pendingMeta.current = { clientHash: img.dHash, thumbnail: img.thumbnail };
        setPhase("pending");
      } else {
        setPhase("done");
        await remember(view, rules.ruleVersion);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof ApiError ? e : new ApiError("CLIENT", (e as Error).message || "Could not read that image", 0));
      setPhase("error");
    }
  }, [rules, remember]);

  const confirm = useCallback(async (nutrition: NutritionFacts) => {
    if (!scan) return;
    setPhase("confirming");
    try {
      const res = await confirmScan(scan.scanId, nutrition);
      const meta = pendingMeta.current;
      const view: ScanView = { ...res, source: "NETWORK", clientHash: meta?.clientHash ?? scan.clientHash, thumbnail: meta?.thumbnail, savedAt: Date.now() };
      setScan(view);
      setPhase("done");
      await remember(view, rules.ruleVersion);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("CLIENT", (e as Error).message, 0));
      setPhase("error");
    }
  }, [scan, rules.ruleVersion, remember]);

  const runDemo = useCallback(() => {
    setError(null);
    setUpload(null);
    setPhase("analyzing");
    window.setTimeout(() => {
      setScan({ ...demoScan(rules), source: "DEMO", clientHash: "demo", savedAt: Date.now() });
      setPhase("done");
    }, 1400);
  }, [rules]);

  const openRecent = useCallback((view: ScanView) => {
    setScan({ ...view, source: "L1" });
    setError(null);
    setPhase("done");
  }, []);

  const reset = useCallback(() => {
    abort.current?.abort();
    setPhase("idle");
    setScan(null);
    setError(null);
    setUpload(null);
  }, []);

  return { rules, setRules, phase, scan, error, recent, upload, scanFile, confirm, runDemo, openRecent, reset, apiConfigured };
}
