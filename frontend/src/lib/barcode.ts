/**
 * Barcode decoding on the device. Uses the native BarcodeDetector where the
 * browser has it (Chrome/Android) and the zxing-wasm ponyfill elsewhere (iOS Safari, Firefox).
 */
/** Retail barcodes, plus QR for the link on Serbian fiscal receipts. */
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "qr_code"] as const;

type Detector = { detect(source: ImageBitmapSource): Promise<{ rawValue: string }[]> };
let detector: Promise<Detector> | null = null;

export function getDetector(): Promise<Detector> {
  detector ??= (async () => {
    const native = (globalThis as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
    if (native) {
      const supported = await native.getSupportedFormats().catch(() => [] as string[]);
      // Native only when it can read everything we need (some builds lack QR).
      if (FORMATS.every((f) => supported.includes(f))) return new native({ formats: [...FORMATS] });
    }
    const { BarcodeDetector } = await import("barcode-detector/ponyfill");
    return new BarcodeDetector({ formats: [...FORMATS] }) as unknown as Detector;
  })();
  return detector;
}

const RECEIPT = /suf\.purs\.gov\.rs/i;

/**
 * Every code found in an image file. A phone photo of a receipt is large and the
 * QR is dense, so when the whole picture gives nothing it is tried again scaled
 * down, in parts (the QR is usually in the lower half) and with more contrast.
 */
export async function codesFromImage(file: Blob): Promise<string[]> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return []; }
  const det = await getDetector();
  const read = async (src: ImageBitmapSource) => {
    try { return (await det.detect(src)).map((f) => f.rawValue.trim()).filter(Boolean); } catch { return []; }
  };
  let found = await read(bitmap);
  if (!found.length) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const W = bitmap.width, H = bitmap.height;
    // [x, y, w, h] as parts of the image, longest side in px, extra contrast
    const tries: [number, number, number, number, number, boolean][] = [
      [0, 0, 1, 1, 1600, false], [0, 0, 1, 1, 1000, false],
      [0, 0.4, 1, 0.6, 1600, false], [0, 0.2, 1, 0.6, 1600, false], [0, 0, 1, 0.6, 1600, false],
      [0.15, 0.15, 0.7, 0.7, 1400, false],
      [0, 0, 1, 1, 1600, true], [0, 0.4, 1, 0.6, 1600, true],
    ];
    for (const [x, y, w, h, max, contrast] of tries) {
      if (!ctx) break;
      const sw = W * w, sh = H * h, k = Math.min(1, max / Math.max(sw, sh));
      canvas.width = Math.round(sw * k); canvas.height = Math.round(sh * k);
      ctx.filter = contrast ? "grayscale(1) contrast(1.8)" : "none";
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, W * x, H * y, sw, sh, 0, 0, canvas.width, canvas.height);
      found = await read(canvas);
      if (found.length) break;
    }
  }
  bitmap.close();
  return found;
}

/** The receipt link or retail barcode in an image file, or null. */
export async function barcodeFromImage(file: Blob): Promise<string | null> {
  const codes = await codesFromImage(file);
  return codes.find((c) => RECEIPT.test(c)) ?? codes.find((c) => /^\d{8,14}$/.test(c)) ?? codes[0] ?? null;
}
