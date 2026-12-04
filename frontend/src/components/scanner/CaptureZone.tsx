"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import { Camera, ImageUp, Loader2, Sparkles } from "lucide-react";
import type { Phase, UploadStats } from "@/hooks/useLabelLens";

const BUSY: Phase[] = ["preparing", "analyzing", "confirming"];

export function CaptureZone({ phase, upload, onFile, onDemo, apiConfigured }: {
  phase: Phase;
  upload: UploadStats | null;
  onFile: (file: File, question: string) => void;
  onDemo: () => void;
  apiConfigured: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [question, setQuestion] = useState("");
  const [dragging, setDragging] = useState(false);
  const busy = BUSY.includes(phase);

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
          "ticks relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden border bg-panel transition-colors md:aspect-[16/11]",
          dragging ? "border-signal bg-signal/5" : "border-line",
        )}
      >
        {/* viewfinder corners */}
        <Corners active={busy || dragging} />

        {upload?.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={upload.preview} alt="Uploaded label" className="absolute inset-0 h-full w-full object-contain p-10 opacity-60" />
        ) : null}

        {busy && (
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute inset-x-0 h-1/3 animate-scan bg-gradient-to-b from-transparent via-signal/15 to-transparent" />
            <div className="absolute inset-x-0 top-1/2 h-px animate-scan bg-signal shadow-[0_0_24px_var(--color-signal)]" />
          </div>
        )}

        <div className="relative z-10 flex flex-col items-center gap-5 px-6 text-center">
          {busy ? (
            <>
              <Loader2 className="size-7 animate-spin text-signal" />
              <p className="font-mono text-[12px] tracking-[0.14em] text-ink">
                {phase === "preparing" ? "COMPRESSING · HASHING" : phase === "confirming" ? "LOCKING VERDICT" : "RUNNING HARNESS"}
                <span className="animate-blink">_</span>
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-medium tracking-[-0.02em] text-ink md:text-2xl">
                Point at the back of the pack.
              </p>
              <p className="max-w-sm text-[14px] text-ink-dim">
                Nutrition table and ingredient list in frame. Drop a photo here, or use your camera.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => cameraRef.current?.click()}
                  disabled={!apiConfigured}
                  className="inline-flex h-11 items-center gap-2 bg-signal px-5 font-medium text-canvas transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 md:hidden"
                >
                  <Camera className="size-4" /> Take photo
                </button>
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={!apiConfigured}
                  className="inline-flex h-11 items-center gap-2 border border-line-strong px-5 font-medium text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ImageUp className="size-4" /> Upload label
                </button>
                <button
                  onClick={onDemo}
                  className="inline-flex h-11 items-center gap-2 px-4 font-mono text-[12px] tracking-[0.1em] text-ink-dim transition hover:text-signal"
                >
                  <Sparkles className="size-4" /> TRY DEMO LABEL
                </button>
              </div>
              {!apiConfigured && (
                <p className="font-mono text-[11px] tracking-[0.1em] text-warn">
                  BACKEND NOT CONNECTED · DEMO MODE ONLY
                </p>
              )}
            </>
          )}
        </div>

        {upload && (
          <div className="absolute bottom-3 left-4 right-4 z-10 flex justify-between font-mono text-[11px] text-ink-faint num">
            <span>{kb(upload.bytesBefore)} → {kb(upload.bytesAfter)} JPEG</span>
            <span>EXIF STRIPPED</span>
          </div>
        )}

        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      </div>

      <label className="group flex items-center gap-3 border border-line bg-panel px-4 focus-within:border-line-strong">
        <span className="font-mono text-[11px] tracking-[0.12em] text-ink-faint">ASK</span>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value.slice(0, 280))}
          placeholder="Optional — e.g. Is this OK for a 6-year-old?"
          className="h-12 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-faint focus:outline-none"
        />
        <span className="font-mono text-[11px] text-ink-faint num">{question.length}/280</span>
      </label>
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
