"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { getCountry } from "@/lib/country";
import { aiEnabled, analyzeLabel, askLabel, confirmScan, markAiOff } from "@/lib/api";
import { barcodeFromImage } from "@/lib/barcode";
import { clientOnlyHits, splitIngredients, worst } from "@/lib/engine";
import { prepareImage } from "@/lib/image";
import { collections } from "@/lib/collections";
import * as l1 from "@/lib/l1-cache";
import type { ManualEntry } from "@/lib/manual";
import { fetchProduct, ProductNotFound, rankAlternatives, searchCategory, validBarcode, type Alternative, type OffProduct } from "@/lib/off";
import { DEFAULT_RULES, normalizeRules, withVersion } from "@/lib/rules";
import { evaluateSubject, subjectKey, type Subject } from "@/lib/subject";
import { pushRules } from "@/lib/sync";
import { isReceiptUrl } from "@/lib/receipt";
import { submitLabel } from "@/lib/community";
import { ApiError, type NutritionFacts, type RuleProfile, type ScanView } from "@/lib/types";

export type Phase = "idle" | "preparing" | "lookup" | "analyzing" | "pending" | "confirming" | "done" | "error";

export interface UploadStats {
  bytesBefore: number;
  bytesAfter: number;
  preview: string;
}

const MAX_COMPARE = 3;

/**
 * Owns the scan lifecycle. Three ways in:
 *  - barcode (camera, photo or typed) → Open Food Facts → rule engine   · free, no AI
 *  - typed values                       → rule engine                     · free, no AI
 *  - label photo without a barcode      → backend vision model (when configured)
 */
export function useLabelLens() {
  const [aiReady, setAiReady] = useState(false);
  useEffect(() => { void aiEnabled().then(setAiReady); }, []);
  const [rules, setRulesState] = useState<RuleProfile>(() => withVersion(DEFAULT_RULES));
  /** `reveal` bumps on every finished scan, so the page can bring the recommendation into view. Rule edits don't bump it. */
  const [{ phase, reveal }, setPhase] = useReducer(
    (st: { phase: Phase; reveal: number }, p: Phase) => ({ phase: p, reveal: p === "done" ? st.reveal + 1 : st.reveal }),
    { phase: "idle", reveal: 0 },
  );
  const [scan, setScan] = useState<ScanView | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [recent, setRecent] = useState<ScanView[]>([]);
  const [upload, setUpload] = useState<UploadStats | null>(null);
  const [candidates, setCandidates] = useState<{ for: string; items: OffProduct[]; loading: boolean; failed?: boolean } | null>(null);
  const [compare, setCompare] = useState<Subject[]>([]);
  /** Short message under the scanner (e.g. a label went to the community base). */
  const [notice, setNotice] = useState<"cm.approved" | "cm.sent" | "cm.signIn" | null>(null);
  /** A photo with no barcode, handed to the on-device label reader. */
  const [ocrRequest, setOcrRequest] = useState<{ id: number; file: File } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const pendingMeta = useRef<{ clientHash: string; thumbnail?: string } | null>(null);

  useEffect(() => {
    l1.loadProfile().then((p) => p && setRulesState(normalizeRules(p))).catch(() => {});
    l1.recentScans().then((r) => setRecent(r.filter(notDemo))).catch(() => {});
    // Account sync: products added by family members, or the account's data arriving on a new device.
    const reload = () => void l1.recentScans().then((r) => setRecent(r.filter(notDemo))).catch(() => {});
    const remoteRules = (e: Event) => {
      const next = withVersion(normalizeRules((e as CustomEvent<RuleProfile>).detail));
      setRulesState(next);
      l1.saveProfile(next).catch(() => {});
      setScan((s) => (s?.subject ? evaluateSubject(s.subject, next, s) : s && mergeClientRules(s, next)));
    };
    window.addEventListener("ll:recent", reload);
    window.addEventListener("ll:remote-rules", remoteRules);
    return () => { window.removeEventListener("ll:recent", reload); window.removeEventListener("ll:remote-rules", remoteRules); };
  }, []);

  const remember = useCallback(async (view: ScanView, ruleVersion: number) => {
    if (view.state !== "COMPLETE") return;
    collections.claim(view.clientHash);
    await l1.putScan(view, view.subject ? 0 : ruleVersion).catch(() => {});
    setRecent((await l1.recentScans().catch(() => [])).filter(notDemo));
  }, []);

  /** Rule change: anything evaluated on the device re-runs immediately. */
  const setRules = useCallback((next: RuleProfile) => {
    const versioned = withVersion(next);
    setRulesState(versioned);
    l1.saveProfile(versioned).catch(() => {});
    pushRules(versioned);
    setScan((s) => (s?.subject ? evaluateSubject(s.subject, versioned, s) : s && mergeClientRules(s, versioned)));
  }, []);

  const begin = () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError(null);
    return ctrl;
  };

  const loadCandidates = useCallback((product: OffProduct) => {
    const key = product.code;
    setCandidates({ for: key, items: [], loading: true });
    searchCategory(product, undefined, getCountry().off)
      .then((items) => setCandidates((c) => (c?.for === key ? { for: key, items, loading: false } : c)))
      .catch(() => setCandidates((c) => (c?.for === key ? { ...c, loading: false, failed: true } : c)));
  }, []);

  const show = useCallback(async (subject: Subject) => {
    const view = evaluateSubject(subject, rules);
    setScan(view);
    setPhase("done");
    await remember(view, rules.ruleVersion);
    if (subject.kind === "off") loadCandidates(subject.product);
    else {
      setCandidates(null);
    }
  }, [rules, remember, loadCandidates]);

  const scanBarcode = useCallback(async (raw: string) => {
    const code = raw.replace(/\D/g, "");
    const ctrl = begin();
    if (!validBarcode(code)) {
      setError(new ApiError("INVALID_BARCODE", "That doesn't look like a product barcode. Check the 8 or 13 digits under the bars.", 0));
      setPhase("error");
      return;
    }
    setUpload(null);
    setPhase("lookup");
    const t0 = performance.now();
    try {
      const product = await fetchProduct(code, ctrl.signal);
      await show({ kind: "off", product, fetchMs: Math.round(performance.now() - t0) });
      // Grow the shared product base (server re-fetches; fire and forget).
      void fetch("/api/products/learn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ barcode: product.code }), keepalive: true }).catch(() => {});
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof ProductNotFound
        ? new ApiError("PRODUCT_NOT_FOUND", `Barcode ${code} isn't in the open product database yet. Type the values from the label instead; it takes about 20 seconds.`, 404)
        : new ApiError("LOOKUP_FAILED", "The product database didn't answer. Check your connection and try again.", 0));
      setPhase("error");
    }
  }, [show]);

  const scanFile = useCallback(async (file: File, question: string) => {
    const ctrl = begin();
    setPhase("preparing");
    try {
      const img = await prepareImage(file);
      setUpload({ bytesBefore: img.bytesBefore, bytesAfter: img.bytesAfter, preview: img.thumbnail });

      // A barcode in the photo is the free, exact path: try it first.
      const code = await barcodeFromImage(file);
      if (code && validBarcode(code) && !question.trim()) return scanBarcode(code);
      // A photo of a fiscal receipt's QR code: open the receipt reader.
      if (code && isReceiptUrl(code)) {
        window.dispatchEvent(new CustomEvent("ll:receipt", { detail: code }));
        setPhase("idle");
        return;
      }

      if (!(await aiEnabled())) {
        // No barcode and no AI reader: read the label text on the device instead.
        setOcrRequest({ id: Date.now(), file });
        setPhase("idle");
        return;
      }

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
      const view = mergeClientRules({ ...res, source: "NETWORK", clientHash: img.dHash, thumbnail: img.thumbnail, savedAt: Date.now() }, rules);
      setScan(view);
      setCandidates(null);
      if (res.state === "PENDING_VERIFICATION") {
        pendingMeta.current = { clientHash: img.dHash, thumbnail: img.thumbnail };
        setPhase("pending");
      } else {
        setPhase("done");
        await remember(view, rules.ruleVersion);
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      if (e instanceof ApiError && e.code === "AI_UNAVAILABLE") {
        // Backend is up but has no AI key: fall back to reading the label on the device.
        markAiOff();
        setAiReady(false);
        setOcrRequest({ id: Date.now(), file });
        setPhase("idle");
        return;
      }
      setError(e instanceof ApiError ? e : new ApiError("CLIENT", (e as Error).message || "Could not read that image", 0));
      setPhase("error");
    }
  }, [rules, remember, scanBarcode]);

  const confirm = useCallback(async (nutrition: NutritionFacts) => {
    if (!scan) return;
    setPhase("confirming");
    try {
      const res = await confirmScan(scan.scanId, nutrition);
      const meta = pendingMeta.current;
      const view = mergeClientRules({ ...res, source: "NETWORK", clientHash: meta?.clientHash ?? scan.clientHash, thumbnail: meta?.thumbnail, savedAt: Date.now() }, rules);
      setScan(view);
      setPhase("done");
      await remember(view, rules.ruleVersion);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("CLIENT", (e as Error).message, 0));
      setPhase("error");
    }
  }, [scan, rules, remember]);

  const submitManual = useCallback(async (entry: ManualEntry) => {
    begin();
    setUpload(null);
    await show({ kind: "manual", entry });
    // With a barcode, the label is offered to the community base (in the background).
    void submitLabel(entry).then((r) => r && setNotice(r === "approved" ? "cm.approved" : r === "pending" ? "cm.sent" : r === "signin" ? "cm.signIn" : null));
    if (!entry.note || entry.note.a != null) return;
    // A question asked while entering the label: the AI answer becomes the label's note.
    const note: NonNullable<ManualEntry["note"]> = await askLabel({
      productName: entry.name, nutrition: entry.nutrition, ingredients: splitIngredients(entry.ingredientsText),
      question: entry.note.q, rules,
    }).then((r) => ({ q: entry.note!.q, a: r.explanation ?? "" }))
      .catch(() => ({ q: entry.note!.q, a: "", failed: true }));
    const answered: ManualEntry = { ...entry, note };
    // Only if the user is still looking at this label.
    setScan((s) => (s?.subject?.kind === "manual" && s.subject.entry === entry ? evaluateSubject({ kind: "manual", entry: answered }, rules, s) : s));
    const view = evaluateSubject({ kind: "manual", entry: answered }, rules);
    await remember(view, rules.ruleVersion);
    // …and goes straight into the label's own note (Recent scans → edit), after anything already written there.
    if (!note.failed && note.a) {
      const old = collections.getMeta(view.clientHash)?.note?.trim();
      collections.setMeta([view.clientHash], { note: `${old ? `${old}

` : ""}${note.q}
→ ${note.a}`.slice(-2000) });
    }
  }, [show, rules, remember]);


  const removeRecent = useCallback(async (hashes: string[]) => {
    await l1.deleteScans(hashes).catch(() => {});
    setRecent((await l1.recentScans().catch(() => [])).filter(notDemo));
  }, []);

  const clearRecent = useCallback(async () => {
    await l1.clearScans().catch(() => {});
    setRecent([]);
  }, []);

  const openRecent = useCallback((view: ScanView) => {
    setError(null);
    if (view.subject) void show(view.subject);
    else {
      setScan({ ...view, source: "L1" });
      setCandidates(null);
      setPhase("done");
    }
  }, [show]);

  /** Products from a receipt: each gets its verdict and lands in the open program (no navigation). */
  const importProducts = useCallback(async (products: OffProduct[]) => {
    for (const product of products) {
      const view = evaluateSubject({ kind: "off", product, fetchMs: 0 }, rules);
      collections.claim(view.clientHash);
      await l1.putScan(view, 0).catch(() => {});
    }
    setRecent((await l1.recentScans().catch(() => [])).filter(notDemo));
  }, [rules]);

  const openProduct = useCallback((product: OffProduct) => {
    void show({ kind: "off", product, fetchMs: 0 });
  }, [show]);

  const toggleCompare = useCallback((s: Subject) => {
    setCompare((list) => {
      const key = subjectKey(s);
      if (list.some((x) => subjectKey(x) === key)) return list.filter((x) => subjectKey(x) !== key);
      return [...list, s].slice(-MAX_COMPARE);
    });
  }, []);

  const reset = useCallback(() => {
    abort.current?.abort();
    setPhase("idle");
    setScan(null);
    setError(null);
    setUpload(null);
    setCandidates(null);
  }, []);

  const productSubject = scan?.subject?.kind === "off" ? scan.subject : null;
  const alternatives: { loading: boolean; failed: boolean; items: Alternative[]; retry: () => void } | null =
    productSubject && candidates?.for === productSubject.product.code && scan?.status
      ? {
          loading: candidates.loading,
          failed: !!candidates.failed,
          items: rankAlternatives(candidates.items, productSubject.product, rules, scan.status),
          retry: () => loadCandidates(productSubject.product),
        }
      : null;

  return {
    notice, clearNotice: () => setNotice(null),
    rules, setRules, phase, reveal, scan, error, recent, upload, alternatives, compare,
    ocrRequest, clearOcr: () => setOcrRequest(null),
    scanFile, scanBarcode, submitManual, confirm, openRecent, removeRecent, clearRecent, openProduct, importProducts, toggleCompare, reset, apiConfigured: aiReady,
  };
}

/** Allergens and ultra-processing are evaluated on the device, also for AI-read labels. */
function mergeClientRules(view: ScanView, rules: RuleProfile): ScanView {
  if (view.subject || !view.status) return view;
  const base = view.triggeredRules.filter((r) => !/^(ALLERGEN|AVOID_|MAX_FAT$)/.test(r.ruleId));
  const extra = clientOnlyHits(rules, view.ingredients, view.nutrition?.fatG);
  const triggeredRules = [...base, ...extra];
  const status = extra.reduce((s, r) => worst(s, r.severity), base.reduce((s, r) => worst(s, r.severity), "PASS" as NonNullable<ScanView["status"]>));
  return { ...view, triggeredRules, status };
}

/** Entries saved by the removed demo sample (older versions) stay out of the list. */
function notDemo(v: ScanView) {
  return (v.source as string) !== "DEMO" && (v.subject as { kind: string } | undefined)?.kind !== "demo";
}
