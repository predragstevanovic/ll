/**
 * Client-side pre-processing before anything touches the network:
 * downscale + re-encode to JPEG (smaller upload, strips EXIF/GPS) and a 64-bit
 * perceptual difference hash used as the L1 cache key.
 */

const MAX_EDGE = 1600;

export interface PreparedImage {
  blob: Blob;
  dHash: string;
  thumbnail: string;
  bytesBefore: number;
  bytesAfter: number;
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);

    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });

    return {
      blob,
      dHash: dHash(bitmap),
      thumbnail: await thumbnail(bitmap),
      bytesBefore: file.size,
      bytesAfter: blob.size,
    };
  } finally {
    bitmap.close();
  }
}

function dHash(bitmap: ImageBitmap): string {
  const c = new OffscreenCanvas(9, 8);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const { data } = ctx.getImageData(0, 0, 9, 8);
  const gray = (x: number, y: number) => {
    const i = (y * 9 + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  // 64 bits as two 32-bit words (rows 0-3, rows 4-7).
  const words = [0, 0];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const w = y < 4 ? 0 : 1;
      words[w] = ((words[w] << 1) | (gray(x, y) > gray(x + 1, y) ? 1 : 0)) >>> 0;
    }
  }
  return words.map((w) => w.toString(16).padStart(8, "0")).join("");
}

async function thumbnail(bitmap: ImageBitmap): Promise<string> {
  const edge = 160;
  const scale = edge / Math.max(bitmap.width, bitmap.height);
  const c = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
  const blob = await c.convertToBlob({ type: "image/webp", quality: 0.7 });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });
}
