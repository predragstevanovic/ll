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
      if (FORMATS.some((f) => supported.includes(f))) return new native({ formats: FORMATS.filter((f) => supported.includes(f)) });
    }
    const { BarcodeDetector } = await import("barcode-detector/ponyfill");
    return new BarcodeDetector({ formats: [...FORMATS] }) as unknown as Detector;
  })();
  return detector;
}

/** Returns the first retail barcode in an image file, or null. */
export async function barcodeFromImage(file: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const found = await (await getDetector()).detect(bitmap);
    bitmap.close();
    return found[0]?.rawValue ?? null;
  } catch {
    return null;
  }
}
