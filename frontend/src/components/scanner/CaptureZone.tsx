"use client";

import { useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import clsx from "clsx";
import { ArrowRight, ImageUp, Loader2, PenLine, ScanBarcode, Sparkles } from "lucide-react";
import type { Phase, UploadStats } from "@/hooks/useLabelLens";

const BUSY: Phase[] = ["preparing", "lookup", "analyzing", "confirming"];
const BUSY_LABEL = { preparing: "cap.busy.preparing", lookup: "cap.busy.lookup", analyzing: "cap.busy.analyzing", confirming: "cap.busy.confirming" } as const;

export function CaptureZone({ phase, upload, apiConfigured, onFile, onBarcode, onScanCamera, onManual, onDemo }: {
  phase: Phase;
  upload: UploadStats | null;
  apiConfigured: boolean;
  onFile: (file: File, question: string) => void;
  onBarcode: (code: string) => void;
  onScanCamera: () => void;
  onManual: () => void;
  onDemo: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [question, setQuestion] = useState("");
  const [code, setCode] = useState("");
  const [dragging, setDragging] = useState(false);
  const busy = BUSY.includes(phase);
  const { t } = useT();

  const take = (files: FileList | null) => {
    const f = files?.[0];
    if (f && !busy) onFile(f, question);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files); }}
        className={clsx(
          "spot relative flex min-h-[420px] flex-col items-center justify-center overflow-hidden md:aspect-[16/11]",
          dragging && "!border-signal bg-signal/5",
        )}
      >
        <Corners active={busy || dragging} />

        {upload?.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={upload.preview} alt="Uploaded label" className="absolute inset-0 h-full w-full object-contain p-10 opacity-40" />
        ) : null}

        {busy && (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute inset-x-0 h-1/3 animate-scan bg-gradient-to-b from-transparent via-signal/15 to-transparent" />
            <div className="absolute inset-x-0 top-1/2 h-px animate-scan bg-signal shadow-[0_0_24px_var(--color-signal)]" />
          </div>
        )}

        <div className="relative z-10 flex w-full max-w-md flex-col items-center gap-5 px-6 py-10 text-center">
          {busy ? (
            <>
              <Loader2 className="size-7 animate-spin text-signal-ink" />
              <p className="font-mono text-[12px] tracking-[0.14em] text-ink">
                {t(BUSY_LABEL[phase as keyof typeof BUSY_LABEL])}<span className="animate-blink">_</span>
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-2xl font-bold tracking-[-0.03em] text-ink md:text-[28px]">
                {t("cap.title")}
              </p>
              <p className="max-w-sm text-[14px] leading-relaxed text-ink-dim">
                {t("cap.body")}
              </p>

              <button onClick={onScanCamera} className="btn-signal w-full max-w-xs justify-center">
                <ScanBarcode className="size-5" /> {t("cap.camera")}
              </button>

              <form
                onSubmit={(e) => { e.preventDefault(); if (code.trim()) onBarcode(code); }}
                className="flex w-full max-w-xs items-center rounded-full border border-line bg-canvas pl-4 transition focus-within:border-signal"
              >
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 14))}
                  inputMode="numeric"
                  placeholder={t("cap.typePh")}
                  aria-label={t("cap.typeAria")}
                  className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[14px] text-ink placeholder:font-sans placeholder:text-ink-faint focus:outline-none"
                />
                <button type="submit" aria-label={t("cap.lookup")} disabled={code.length < 8} className="m-1 flex size-9 items-center justify-center rounded-full bg-ink text-canvas transition disabled:opacity-30">
                  <ArrowRight className="size-4" />
                </button>
              </form>

              <div className="flex w-full max-w-xs items-center gap-3 font-mono text-[10px] tracking-[0.14em] text-ink-faint">
                <span className="h-px flex-1 bg-line" /> {t("cap.noBarcode")} <span className="h-px flex-1 bg-line" />
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                <button onClick={() => fileRef.current?.click()} className="btn-ghost h-10 px-4 text-[14px]">
                  <ImageUp className="size-4" /> {t("cap.upload")}
                </button>
                <button onClick={onManual} className="btn-ghost h-10 px-4 text-[14px]">
                  <PenLine className="size-4" /> {t("cap.manual")}
                </button>
                <button onClick={onDemo} className="inline-flex h-10 items-center gap-2 rounded-full px-3 font-mono text-[11px] tracking-[0.1em] text-ink-dim transition hover:bg-signal/15 hover:text-ink">
                  <Sparkles className="size-4" /> {t("cap.demo")}
                </button>
              </div>
              <p className="font-mono text-[10px] leading-relaxed tracking-[0.08em] text-ink-faint">
                {apiConfigured ? t("cap.hintAi") : t("cap.hintFree")}
              </p>
            </>
          )}
        </div>

        {upload && !busy && (
          <div className="absolute bottom-3 left-4 right-4 z-10 flex justify-between font-mono text-[11px] text-ink-faint num">
            <span>{kb(upload.bytesBefore)} → {kb(upload.bytesAfter)} JPEG</span>
            <span>{t("cap.exif")}</span>
          </div>
        )}

        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      </div>

      {apiConfigured && (
        <label className="group flex items-center gap-3 rounded-full border border-line bg-panel px-5 transition focus-within:border-signal focus-within:shadow-[0_0_0_4px_rgb(160_241_16/0.15)]">
          <span className="font-mono text-[11px] tracking-[0.12em] text-ink-faint">{t("cap.ask")}</span>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value.slice(0, 280))}
            placeholder={t("cap.askPh")}
            className="h-12 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-faint focus:outline-none"
          />
          <span className="font-mono text-[11px] text-ink-faint num">{question.length}/280</span>
        </label>
      )}
    </div>
  );
}

function Corners({ active }: { active: boolean }) {
  const c = clsx("absolute size-6 border-ink transition-colors", active && "border-signal");
  return (
    <div aria-hidden className="pointer-events-none absolute inset-5">
      <span className={clsx(c, "left-0 top-0 border-l-2 border-t-2")} />
      <span className={clsx(c, "right-0 top-0 border-r-2 border-t-2")} />
      <span className={clsx(c, "bottom-0 left-0 border-b-2 border-l-2")} />
      <span className={clsx(c, "bottom-0 right-0 border-b-2 border-r-2")} />
    </div>
  );
}

const kb = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
