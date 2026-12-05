"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CameraOff, Flashlight, FlashlightOff, Loader2 } from "lucide-react";
import { getDetector } from "@/lib/barcode";
import { useT } from "@/lib/i18n";

type Torchable = MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };

/**
 * Large live camera reader. Decoding runs on the device; the video never leaves it.
 * Every other frame is also read as a full-resolution crop of the frame area, which
 * is what makes small barcodes and the dense QR on fiscal receipts read reliably.
 */
export function CameraView({ shape, accept, onCode, hint }: {
  shape: "bar" | "qr";
  accept: (code: string) => boolean;
  onCode: (code: string) => void;
  hint: string;
}) {
  const { t } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const cb = useRef({ accept, onCode });
  useEffect(() => { cb.current = { accept, onCode }; });
  const [state, setState] = useState<"starting" | "live" | "denied">("starting");
  const [torch, setTorch] = useState<boolean | null>(null);
  const [hit, setHit] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let frame = 0;
    const canvas = document.createElement("canvas");
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (stopped) return stream.getTracks().forEach((x) => x.stop());
        const tr = stream.getVideoTracks()[0];
        track.current = tr;
        const caps = (tr.getCapabilities?.() ?? {}) as Torchable;
        if (caps.focusMode?.includes("continuous")) tr.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        if (caps.torch) setTorch(false);
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setState("live");
        const detector = await getDetector();
        const tick = async () => {
          if (stopped) return;
          try {
            if (v.readyState >= 2 && v.videoWidth) {
              let src: ImageBitmapSource = v;
              if (frame++ % 2) {
                const vw = v.videoWidth, vh = v.videoHeight;
                const w = shape === "qr" ? Math.min(vw, vh) * 0.8 : vw * 0.9;
                const h = shape === "qr" ? w : vh * 0.5;
                canvas.width = Math.round(w); canvas.height = Math.round(h);
                canvas.getContext("2d")?.drawImage(v, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, w, h);
                src = canvas;
              }
              const code = (await detector.detect(src)).map((f) => f.rawValue.trim()).find((c) => cb.current.accept(c));
              if (code) {
                navigator.vibrate?.(60);
                setHit(true);
                return cb.current.onCode(code);
              }
            }
          } catch { /* frame not ready */ }
          timer = window.setTimeout(tick, 110);
        };
        void tick();
      } catch {
        setState("denied");
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((x) => x.stop());
      track.current = null;
    };
  }, [shape]);

  const toggleTorch = () => {
    const next = !torch;
    track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setTorch(next)).catch(() => setTorch(null));
  };

  const corner = "absolute size-9 border-signal";
  return (
    <div className={clsx("relative -mx-2 overflow-hidden rounded-3xl bg-carbon sm:mx-0", shape === "qr" ? "aspect-square" : "aspect-[4/5] sm:aspect-[4/3]")}>
      <video ref={video} playsInline muted className="h-full w-full object-cover" />
      {state === "live" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className={clsx("relative rounded-2xl shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)] transition-colors duration-200", shape === "qr" ? "aspect-square w-[78%]" : "h-[34%] w-[88%]", hit && "bg-signal/25")}>
            <span className={clsx(corner, "left-0 top-0 rounded-tl-2xl border-l-4 border-t-4")} />
            <span className={clsx(corner, "right-0 top-0 rounded-tr-2xl border-r-4 border-t-4")} />
            <span className={clsx(corner, "bottom-0 left-0 rounded-bl-2xl border-b-4 border-l-4")} />
            <span className={clsx(corner, "bottom-0 right-0 rounded-br-2xl border-b-4 border-r-4")} />
            <span className="absolute inset-x-3 h-0.5 rounded bg-signal shadow-[0_0_18px_var(--color-signal)]" style={{ animation: "scan-sweep 2.4s ease-in-out infinite" }} />
          </div>
        </div>
      )}
      {state === "live" && (
        <p className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[90%] rounded-full bg-black/55 px-4 py-1.5 text-center text-[13px] text-white backdrop-blur">{hint}</p>
      )}
      {torch !== null && (
        <button onClick={toggleTorch} aria-pressed={torch} aria-label={t("cam.torch")}
          className={clsx("absolute right-3 top-3 flex size-11 items-center justify-center rounded-full backdrop-blur transition", torch ? "bg-signal text-carbon" : "bg-black/50 text-white")}>
          {torch ? <Flashlight className="size-5" /> : <FlashlightOff className="size-5" />}
        </button>
      )}
      {state === "starting" && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 font-mono text-[12px] text-white/80">
          <Loader2 className="size-4 animate-spin" /> {t("bs.starting")}
        </div>
      )}
      {state === "denied" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/90">
          <CameraOff className="size-6" />
          <p className="text-[14px]">{t("bs.denied")}</p>
        </div>
      )}
    </div>
  );
}
