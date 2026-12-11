"use client";

// Shrinks a camera photo on the tablet before it is stored or uploaded. The Tab A9 is a low-end
// device, so this decodes once, scales down and re-encodes as JPEG, stepping quality down until
// the file fits the size cap.

export interface Compressed {
  blob: Blob;
  width: number;
  height: number;
}

export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  if (w <= max && h <= max) return { width: w, height: h };
  const k = max / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to an <img> below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", q));

export async function compressImage(file: Blob, maxSide = 1600, maxBytes = 500_000): Promise<Compressed> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo.");
  const img = await decode(file);
  try {
    let side = maxSide;
    for (let attempt = 0; attempt < 4; attempt++) {
      const { width, height } = fitWithin(img.w, img.h, side);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser can't prepare the photo.");
      ctx.drawImage(img.source, 0, 0, width, height);
      for (const q of [0.72, 0.6, 0.5]) {
        const blob = await toBlob(canvas, q);
        if (blob && blob.size <= maxBytes) return { blob, width, height };
      }
      side = Math.round(side * 0.75);
    }
    throw new Error("That photo is too large even after shrinking. Try taking it again a little further away.");
  } finally {
    img.close();
  }
}
