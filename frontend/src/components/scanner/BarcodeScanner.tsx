"use client";

import { isReceiptUrl } from "@/lib/receipt";
import { useT } from "@/lib/i18n";
import { ScanBarcode } from "lucide-react";
import { validBarcode } from "@/lib/off";
import { CameraView } from "./CameraView";
import { Sheet } from "./Sheet";

const accept = (v: string) => validBarcode(v) || isReceiptUrl(v);

/** Live camera barcode reader: retail barcodes, and the QR on a fiscal receipt. */
export function BarcodeScanner({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (code: string) => void }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t("bs.title")} eyebrow={<span className="flex items-center gap-2"><ScanBarcode className="size-4" /> {t("bs.eyebrow")}</span>} wide>
      {open && (
        <>
          <CameraView shape="bar" accept={accept} onCode={onCode} hint={t("bs.frame")} />
          <p className="mt-4 text-[14px] text-ink-dim">{t("bs.help")}</p>
        </>
      )}
    </Sheet>
  );
}
