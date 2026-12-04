import { getCountry } from "./country";
import { parseLabel, sanitize, type ParsedLabel } from "./label-parser";

/**
 * Reads a label photo on the device with Tesseract (WebAssembly). Free, no
 * server, no AI. English plus the languages of the chosen country (German,
 * Dutch, French…) download on first use (2–4 MB each) and are cached by the
 * browser afterwards.
 *
 * Two layout passes (auto + single block) are merged field by field: tables
 * with ruled lines read better in one, free-flowing labels in the other.
 */
export async function readLabel(file: Blob, onProgress?: (p: number) => void): Promise<ParsedLabel & { text: string }> {
  const [{ createWorker }, image] = await Promise.all([import("tesseract.js"), prepare(file)]);
  let pass = 0;
  const langs = ["eng", ...getCountry().ocr];
  const worker = await createWorker(langs, 1, {
    logger: (m) => {
      if (m.status === "recognizing text") onProgress?.(0.3 + (pass + m.progress) * 0.35);
      else if (typeof m.progress === "number") onProgress?.(Math.min(0.3, m.progress * 0.3));
    },
  });
  try {
    const texts: string[] = [];
    for (const psm of ["3", "6"] as const) {
      await worker.setParameters({ tessedit_pageseg_mode: psm as never, preserve_interword_spaces: "1" });
      const { data } = await worker.recognize(image);
      texts.push(data.text);
      pass++;
    }
    onProgress?.(1);
    // PSM 6 keeps table rows together (label + value on one line), so it wins;
    // PSM 3 fills gaps, e.g. free-flowing text around the table.
    const [auto, block] = texts.map(parseLabel);
    const nutrition = sanitize({ ...auto.nutrition, ...block.nutrition });
    const ingredients = auto.ingredients.length > block.ingredients.length ? auto.ingredients : block.ingredients;
    const best = block.found >= auto.found ? block : auto;
    return { nutrition, ingredients, found: Object.keys(nutrition).length, basis: best.basis, usPanel: auto.usPanel || block.usPanel, text: best === block ? texts[1] : texts[0] };
  } finally {
    await worker.terminate();
  }
}

/**
 * Phone photos → OCR-friendly: large photos scaled to ≤2400 px (faster, and
 * Tesseract does its own binarisation better than a global threshold), gray.
 */
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = "grayscale(1) contrast(1.15)";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  removeRules(ctx, canvas.width, canvas.height);
  return canvas;
}

/**
 * Nutrition tables are ruled; Tesseract reads the lines as characters and
 * loses whole rows. Long straight dark runs (much longer than any glyph) are
 * painted white, horizontally and vertically.
 */
function removeRules(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i];
  const dark = (sum / (d.length / 4)) * 0.6;
  const isDark = (x: number, y: number) => d[(y * w + x) * 4] < dark;
  const erase: number[] = [];
  const minH = Math.max(40, w * 0.12), minV = Math.max(40, h * 0.06);
  for (let y = 0; y < h; y++) {
    for (let x = 0, run = 0; x <= w; x++) {
      if (x < w && isDark(x, y)) run++;
      else { if (run >= minH) for (let k = x - run; k < x; k++) erase.push(y * w + k); run = 0; }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0, run = 0; y <= h; y++) {
      if (y < h && isDark(x, y)) run++;
      else { if (run >= minV) for (let k = y - run; k < y; k++) erase.push(k * w + x); run = 0; }
    }
  }
  for (const p of erase) d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 255;
  ctx.putImageData(img, 0, 0);
}
