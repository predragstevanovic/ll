"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw, ScanBarcode } from "lucide-react";
import { useLabelLens } from "@/hooks/useLabelLens";
import { hasKey, useT } from "@/lib/i18n";
import { subjectKey } from "@/lib/subject";
import { ErrorBoundary } from "./ErrorBoundary";
import { ReceiptSheet } from "./receipt/ReceiptSheet";
import { FamilyMatrix } from "./verdict/FamilyMatrix";
import { ShoppingList } from "./shopping/ShoppingList";
import { RecallBanner } from "./alerts/AlertsBell";
import { allSpaces, MAIN, useCollections } from "@/lib/collections";
import { shopping } from "@/lib/shopping";
import { useSettings } from "@/lib/settings";
import { speak, verdictSpeech } from "@/lib/voice";
import { ensureCatalog } from "@/lib/catalog";
import { isReceiptUrl } from "@/lib/receipt";
import { BarcodeScanner } from "./scanner/BarcodeScanner";
import { CaptureZone } from "./scanner/CaptureZone";
import { HitlVerificationModal } from "./scanner/HitlVerificationModal";
import { ManualEntryModal } from "./scanner/ManualEntryModal";
import { RecentScans } from "./scanner/RecentScans";
import { Architecture } from "./sections/Architecture";
import { RulesPanel } from "./scanner/RulesPanel";
import { SectionHeader } from "./sections/SectionHeader";
import { PipelineVisualizer } from "./telemetry/PipelineVisualizer";
import { TelemetryPanel } from "./telemetry/TelemetryPanel";
import { Alternatives } from "./verdict/Alternatives";
import { CompareTable } from "./verdict/CompareTable";
import { VerdictPanel } from "./verdict/VerdictPanel";
import { GlucoseCurve } from "./verdict/GlucoseCurve";
import { LiveTrip, TripToasts } from "./shopping/LiveTrip";
import { connectTrip, disconnectTrip, trip } from "@/lib/trip";
import { serverId } from "@/lib/sync";
import { useAuth } from "@/lib/auth";
import { isDesktop } from "@/lib/device";

const NEEDS_MANUAL = new Set(["PRODUCT_NOT_FOUND", "NO_BARCODE_FOUND", "AI_UNAVAILABLE"]);

export function LabelLensApp({ howItWorks }: { howItWorks?: React.ReactNode }) {
  const ll = useLabelLens();
  const { t, lang } = useT();
  const voiceOn = !!useSettings().voice;
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualKey, setManualKey] = useState(0);
  const [receipt, setReceipt] = useState<{ open: boolean; url: string | null }>({ open: false, url: null });
  const [manualBarcode, setManualBarcode] = useState<string | undefined>();
  const [listOpen, setListOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  // On a computer "scan" means picking an image (barcode, receipt QR or label photo); on a phone, the camera.
  const pickRef = useRef<HTMLInputElement>(null);
  const openScanner = () => { if (isDesktop()) pickRef.current?.click(); else setScannerOpen(true); };
  const openScannerRef = useRef(openScanner);
  useEffect(() => { openScannerRef.current = openScanner; });
  const { spaces, active } = useCollections();
  const space = allSpaces(spaces, t).find((s) => s.id === (active ?? MAIN)) ?? { id: MAIN, name: t("rs.mainSpace"), color: "", shared: false };
  const { session } = useAuth();
  // Shared program open: join its live-trip channel (who is in the store, what they put in the cart).
  const tripPid = session && space.shared ? serverId(space.id) : null;
  useEffect(() => {
    if (!session || !tripPid) { disconnectTrip(); return; }
    const md = session.user.user_metadata as { name?: string } | undefined;
    connectTrip(tripPid, space.id, { id: session.user.id, name: md?.name || session.user.email?.split("@")[0] || "?" });
  }, [session, tripPid, space.id]);
  /** A scanned product that was on the shopping list but fails the rules. */
  const [listWarn, setListWarn] = useState<string | null>(null);
  const checked = useRef<string | null>(null);
  // In the store: each scan checks off a matching item on the open program's list.
  useEffect(() => {
    const s = ll.scan;
    if (s?.state !== "COMPLETE" || !s.productName || checked.current === s.clientHash) return;
    checked.current = s.clientHash;
    const barcode = s.subject?.kind === "off" ? s.subject.product.code : undefined;
    const hit = shopping.checkOff(space.id, s.productName, barcode, s.status ?? "WARN");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- shows the result of the check-off
    setListWarn(hit?.status === "FAIL" ? hit.text : null);
    if (Date.now() - s.savedAt < 60_000) trip.announce({ hash: s.clientHash, name: s.productName, status: s.status ?? "WARN" }, space.id);
    if (voiceOn) speak(verdictSpeech(s, t) + (hit?.status === "FAIL" ? ` ${t("vo.listWarn", { x: hit.text })}` : ""), lang);
  }, [ll.scan, space.id, voiceOn, t, lang]);
  // Spoken store mode: the best swap, once it has loaded.
  const toldAlt = useRef<string | null>(null);
  useEffect(() => {
    const s = ll.scan, best = ll.alternatives?.items[0];
    if (!voiceOn || !s || s.status === "PASS" || !best || toldAlt.current === s.clientHash) return;
    toldAlt.current = s.clientHash;
    speak(t("vo.alt", { x: [best.product.brands?.split(",")[0], best.product.product_name].filter(Boolean).join(" ") }), lang, false);
  }, [ll.scan, ll.alternatives, voiceOn, t, lang]);
  const openManual = () => {
    // After "barcode not found", the form keeps that barcode so the label can join the community base.
    setManualBarcode(ll.error?.code === "PRODUCT_NOT_FOUND" ? ll.error.message.match(/\d{8,14}/)?.[0] : undefined);
    setManualKey((k) => k + 1);
    setManualOpen(true);
  };
  const pending = ll.phase === "pending" || (ll.phase === "confirming" && ll.scan?.state === "PENDING_VERIFICATION");
  const { scanBarcode } = ll;

  // Hero "Scan now" asks for the camera; a shared link (?barcode=…) opens that product.
  // Offline catalog of Serbian products: downloaded once in the background, refreshed every few days.
  useEffect(() => {
    const id = window.setTimeout(() => void ensureCatalog(), 4000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const open = () => openScannerRef.current();
    const onReceipt = (e: Event) => setReceipt({ open: true, url: (e as CustomEvent<string>).detail });
    window.addEventListener("ll:scan", open);
    window.addEventListener("ll:receipt", onReceipt);
    const onList = () => setListOpen(true);
    window.addEventListener("ll:list", onList);
    const params = new URLSearchParams(location.search);
    const code = params.get("barcode");
    // Opened from another page or after signing in: /?list=1, /?receipt=1
    for (const [k, ev] of [["list", "ll:list"], ["receipt", "ll:receipt"]] as const) {
      if (params.get(k) !== "1") continue;
      history.replaceState(null, "", "/");
      window.setTimeout(() => window.dispatchEvent(new CustomEvent(ev, { detail: null })), 300);
    }
    if (params.get("scan") === "1") {
      history.replaceState(null, "", "/");
      window.setTimeout(open, 300);
    }
    let timer = 0;
    if (code) timer = window.setTimeout(() => void scanBarcode(code), 400);
    return () => {
      window.removeEventListener("ll:scan", open);
      window.removeEventListener("ll:receipt", onReceipt);
      window.removeEventListener("ll:list", onList);
      window.clearTimeout(timer);
    };
  }, [scanBarcode]);

  const onCode = (code: string) => {
    setScannerOpen(false);
    // The QR on a fiscal receipt: check the whole basket instead of one product.
    if (isReceiptUrl(code)) { setReceipt({ open: true, url: code }); return; }
    void ll.scanBarcode(code);
  };

  // After every scan the page moves to its answer: the recommendation, or the error card in the scanner.
  const { reveal, error } = ll;
  useEffect(() => {
    if (!reveal) return;
    const id = window.setTimeout(() => {
      const el = document.getElementById("verdict");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
      el?.focus({ preventScroll: true });
    }, 120);
    return () => clearTimeout(id);
  }, [reveal]);
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => {
      const el = document.getElementById("scan-error");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
    }, 120);
    return () => clearTimeout(id);
  }, [error]);

  const errKey = ll.error ? `err.${ll.error.code}` : "";
  const errText = ll.error ? (hasKey(errKey) ? t(errKey, { code: ll.error.message.match(/\d{8,14}/)?.[0] ?? "" }) : ll.error.message) : "";
  const subject = ll.scan?.subject;
  const inCompare = !!subject && ll.compare.some((s) => subjectKey(s) === subjectKey(subject));

  return (
    <>
      <section id="scanner" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="01" label={t("s1.label")} title={t("s1.title")}>{t("s1.body")}</SectionHeader>
        <div data-reveal className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
          <ErrorBoundary label="Scanner">
            <div className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
              <CaptureZone
                phase={ll.phase}
                upload={ll.upload}
                apiConfigured={ll.apiConfigured}
                onFile={ll.scanFile}
                onBarcode={(c) => onCode(c)}
                onScanCamera={() => openScanner()}
                onManual={openManual}
                onReceipt={() => setReceipt({ open: true, url: null })}
              />
              {ll.notice && (
                <div role="status" className="flex items-start justify-between gap-3 rounded-2xl border border-signal/40 bg-signal/10 px-4 py-3 text-[13px] leading-relaxed text-ink">
                  <span>{t(ll.notice)}</span>
                  <button onClick={ll.clearNotice} aria-label={t("close")} className="shrink-0 text-ink-faint hover:text-ink">×</button>
                </div>
              )}
              {ll.error && (
                <div id="scan-error" tabIndex={-1} role="alert" className="scroll-mt-24 rounded-2xl border border-fail/40 bg-fail/5 px-5 py-4 outline-none">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-mono text-[11px] tracking-[0.12em] text-fail">{ll.error.code}</div>
                      <p className="mt-1 text-[14px] leading-relaxed text-ink">{errText}</p>
                    </div>
                    <button onClick={ll.reset} className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-ink-dim hover:text-ink">
                      <RotateCcw className="size-3.5" /> {t("err.reset")}
                    </button>
                  </div>
                  {NEEDS_MANUAL.has(ll.error.code) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button onClick={openManual} className="btn-signal h-10 px-4 text-[14px]"><Camera className="size-4" /> {t("err.manual")}</button>
                      {ll.error.code !== "PRODUCT_NOT_FOUND" && (
                        <button onClick={() => openScanner()} className="btn-ghost h-10 px-4 text-[14px]"><ScanBarcode className="size-4" /> {t("err.camera")}</button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </ErrorBoundary>
          <div className="flex flex-col gap-5">
            <ErrorBoundary label="Rules"><RulesPanel rules={ll.rules} onChange={ll.setRules} /></ErrorBoundary>
          </div>
        </div>
      </section>

      <section id="recent" className="mx-auto max-w-7xl scroll-mt-20 px-5 pt-4 md:px-8">
        <div className="rounded-[1.75rem] border border-line bg-[linear-gradient(180deg,var(--panel),transparent)] p-5 md:p-8">
          <ErrorBoundary label="History">
            <RecentScans
              scans={ll.recent}
              rules={ll.rules}
              onOpen={(s) => ll.openRecent(s)}
              onRemove={(h) => void ll.removeRecent(h)}
              onClear={() => void ll.clearRecent()}
              onScan={() => openScanner()}
              onManual={openManual}
              onBarcode={onCode}
            />
          </ErrorBoundary>
        </div>
      </section>

      <section id="verdict" tabIndex={-1} className="outline-none mx-auto max-w-7xl scroll-mt-20 px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="02" label={t("s2.label")} title={t("s2.title")}>{t("s2.body")}</SectionHeader>
        <ErrorBoundary label="Verdict">
          {ll.scan?.state === "COMPLETE" ? (
            <>
              <VerdictPanel scan={ll.scan} rules={ll.rules} inCompare={inCompare} onCompare={subject ? () => ll.toggleCompare(subject) : undefined} />
              <RecallBanner barcode={subject?.kind === "off" ? subject.product.code : undefined} />
              {listWarn && (
                <div role="alert" className="mt-5 flex items-start justify-between gap-3 rounded-2xl border border-fail/50 bg-fail/8 px-4 py-3 text-[14px] text-ink">
                  <span>{t("sh.warn", { x: listWarn })}</span>
                  <button onClick={() => setListOpen(true)} className="shrink-0 text-[13px] text-ink-dim underline underline-offset-2">{t("sh.open")}</button>
                </div>
              )}
              <GlucoseCurve scan={ll.scan} alternative={ll.alternatives?.items.find((a) => a.status === "PASS") ?? ll.alternatives?.items[0]} />
              <FamilyMatrix subject={subject} />
              {ll.alternatives && <Alternatives data={ll.alternatives} onOpen={ll.openProduct} />}
            </>
          ) : (
            <div className="flex min-h-56 items-center justify-center rounded-[1.25rem] border border-dashed border-line-strong bg-panel/40 p-10 text-center">
              <p className="max-w-sm font-mono text-[12px] leading-relaxed tracking-[0.08em] text-ink-faint">
                {pending ? t("s2.pending") : t("s2.empty")}
              </p>
            </div>
          )}
          <CompareTable subjects={ll.compare} rules={ll.rules} onRemove={ll.toggleCompare} />
        </ErrorBoundary>
      </section>

      {howItWorks}

      <section id="telemetry" className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-36">
        <SectionHeader index="04" label={t("s3.label")} title={t("s3.title")}>{t("s3.body")}</SectionHeader>
        <Architecture />
        <div data-reveal className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
          <ErrorBoundary label="Pipeline">
            <div className="spot p-6">
              <div className="mb-6 font-mono text-[11px] tracking-[0.12em] text-ink-faint">{t("tl.pipeline")}</div>
              <PipelineVisualizer key={ll.phase} phase={ll.phase} scan={ll.scan} />
            </div>
          </ErrorBoundary>
          <ErrorBoundary label="Telemetry"><TelemetryPanel scan={ll.scan} /></ErrorBoundary>
        </div>
      </section>

      <input ref={pickRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { document.getElementById("scanner")?.scrollIntoView({ behavior: "smooth" }); void ll.scanFile(f, ""); } }} />
      <BarcodeScanner open={scannerOpen} onClose={() => setScannerOpen(false)} onCode={onCode} />
      <ShoppingList
        open={listOpen}
        space={space.id}
        spaceName={space.name}
        shared={!!space.shared}
        rules={ll.rules}
        onClose={() => setListOpen(false)}
        onScan={() => openScanner()}
        onTrip={() => { setListOpen(false); setTripOpen(true); }}
      />
      <LiveTrip open={tripOpen} space={space.id} spaceName={space.name} onClose={() => setTripOpen(false)} onScan={() => { setTripOpen(false); openScanner(); }} />
      <TripToasts onOpen={() => setTripOpen(true)} />
      <ReceiptSheet
        open={receipt.open}
        url={receipt.url}
        rules={ll.rules}
        onClose={() => setReceipt({ open: false, url: null })}
        onScanQr={() => { setReceipt({ open: false, url: null }); openScanner(); }}
        onOpenProduct={(p) => { setReceipt({ open: false, url: null }); ll.openProduct(p); }}
        onImport={ll.importProducts}
      />
      <ManualEntryModal
        key={ll.ocrRequest ? `ocr-${ll.ocrRequest.id}` : `m-${manualKey}`}
        open={manualOpen || !!ll.ocrRequest}
        photo={ll.ocrRequest?.file}
        ai={ll.apiConfigured}
        barcode={manualBarcode}
        onClose={() => { setManualOpen(false); ll.clearOcr(); }}
        onSubmit={ll.submitManual} />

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
