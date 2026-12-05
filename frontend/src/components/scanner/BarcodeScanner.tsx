"use client";

import { isReceiptUrl } from "@/lib/receipt";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { CameraOff, Loader2, ScanBarcode } from "lucide-react";
import { getDetector } from "@/lib/barcode";
import { validBarcode } from "@/lib/off";
import { Sheet } from "./Sheet";

/** Live camera barcode reader. Decoding runs on the device; the video never leaves it. */
export function BarcodeScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t("bs.title")} eyebrow={<span className="flex items-center gap-2"><ScanBarcode className="size-4" /> {t("bs.eyebrow")}</span>}>
      {open && <Viewfinder onCode={onCode} />}
    </Sheet>
  );
}

function Viewfinder({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "live" | "denied">("starting");
  const { t } = useT();

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setState("live");
        const detector = await getDetector();
        const tick = async () => {
          if (stopped) return;
          try {
            if (v.readyState >= 2) {
              const found = await detector.detect(v);
              const code = found.map((f) => f.rawValue).find((v) => validBarcode(v) || isReceiptUrl(v));
              if (code) {
                navigator.vibrate?.(60);
                return onCode(code);
              }
            }
          } catch { /* frame not ready */ }
          timer = window.setTimeout(tick, 180);
        };
        tick();
      } catch {
        setState("denied");
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-carbon">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        {state === "live" && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative h-[38%] w-[78%] rounded-xl border-2 border-signal/90 shadow-[0_0_0_100vmax_rgb(0_0_0/0.35)]">
              <div className="absolute inset-x-2 top-1/2 h-0.5 animate-pulse bg-signal shadow-[0_0_18px_var(--color-signal)]" />
            </div>
          </div>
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
      <p className="mt-4 text-[14px] text-ink-dim">
        {t("bs.help")}
      </p>
    </div>
  );
}
