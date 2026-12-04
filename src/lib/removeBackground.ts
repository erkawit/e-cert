/**
 * Client-side automatic signature background detection & removal.
 * Works on JPG and PNG files:
 *  1. Inspects border pixels to detect whether a solid/opaque background exists.
 *  2. Removes connected background pixels from the edges AND enclosed paper loops
 *     with smooth anti-aliased edge feathering so signature ink stays crisp.
 *  3. Optionally trims excess transparent padding while preserving exact aspect ratio.
 */

export interface ProcessedSignatureResult {
  file: File;
  previewUrl: string;
  originalPreviewUrl: string;
  hadBackground: boolean;
  backgroundRemoved: boolean;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
}

function loadImageFromFile(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    };
    img.src = objectUrl;
  });
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export async function analyzeAndRemoveSignatureBackground(
  sourceFile: File,
  options?: {
    /** Sensitivity threshold (15-90, default 42). Higher removes more off-white/gray. */
    threshold?: number;
    /** Force removal even if borderline, or skip removal */
    enabled?: boolean;
    /** Auto-trim empty transparent borders around the signature */
    autoTrim?: boolean;
  }
): Promise<ProcessedSignatureResult> {
  const threshold = options?.threshold ?? 42;
  const enabled = options?.enabled ?? true;
  const autoTrim = options?.autoTrim ?? true;

  const { img, objectUrl: originalPreviewUrl } = await loadImageFromFile(sourceFile);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("เบราว์เซอร์ไม่รองรับ Canvas 2D");
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // 1. Sample perimeter pixels to detect if there is a solid background
  let opaqueBorderCount = 0;
  let totalBorderCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;

  const sampleBorder = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    totalBorderCount++;
    if (data[idx + 3] > 200) {
      opaqueBorderCount++;
      sumR += data[idx];
      sumG += data[idx + 1];
      sumB += data[idx + 2];
    }
  };

  const stepX = Math.max(1, Math.floor(w / 60));
  const stepY = Math.max(1, Math.floor(h / 60));
  for (let x = 0; x < w; x += stepX) {
    sampleBorder(x, 0);
    sampleBorder(x, h - 1);
  }
  for (let y = 0; y < h; y += stepY) {
    sampleBorder(0, y);
    sampleBorder(w - 1, y);
  }

  const opaqueRatio = totalBorderCount > 0 ? opaqueBorderCount / totalBorderCount : 0;
  const isJpg = /jpe?g$/i.test(sourceFile.name) || sourceFile.type === "image/jpeg";
  const hadBackground = isJpg || opaqueRatio > 0.45;

  let backgroundRemoved = false;

  if (hadBackground && enabled && opaqueBorderCount > 0) {
    const bgR = sumR / opaqueBorderCount;
    const bgG = sumG / opaqueBorderCount;
    const bgB = sumB / opaqueBorderCount;

    const softBand = 24;
    const hardLimit = threshold;
    const softLimit = threshold + softBand;

    // 2. Flood-fill from all border pixels to mark outer background
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      if (data[idx + 3] < 20) {
        visited[p] = 1;
        queue[tail++] = p;
        return;
      }
      const dist = colorDist(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
      if (dist <= softLimit) {
        visited[p] = 1;
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      tryEnqueue(0, y);
      tryEnqueue(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) tryEnqueue(x - 1, y);
      if (x < w - 1) tryEnqueue(x + 1, y);
      if (y > 0) tryEnqueue(x, y - 1);
      if (y < h - 1) tryEnqueue(x, y + 1);
    }

    // 3. Apply alpha transparency to flood-filled outer background AND enclosed paper loops
    for (let p = 0; p < w * h; p++) {
      const idx = p * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      if (a === 0) continue;

      const dist = colorDist(r, g, b, bgR, bgG, bgB);

      // Also detect enclosed white/paper loops inside signature strokes
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const saturation = maxC - minC;
      const isPaperInsideLoop = dist <= hardLimit * 0.9 && saturation < 28 && maxC > 195;

      if (visited[p] || isPaperInsideLoop) {
        if (dist <= hardLimit) {
          data[idx + 3] = 0;
        } else if (dist < softLimit) {
          const factor = (dist - hardLimit) / softBand;
          data[idx + 3] = Math.round(a * factor * factor);
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    backgroundRemoved = true;
  }

  // 4. Optional auto-trim of empty transparent margins (keeps ink aspect ratio clean!)
  let outCanvas = canvas;
  let outW = w;
  let outH = h;

  if (autoTrim && (backgroundRemoved || !hadBackground)) {
    const finalData = ctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let foundInk = false;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (finalData[(y * w + x) * 4 + 3] > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          foundInk = true;
        }
      }
    }

    if (foundInk) {
      const pad = Math.max(6, Math.round(Math.min(w, h) * 0.03));
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
      const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

      if (cropW > 10 && cropH > 10) {
        outCanvas = document.createElement("canvas");
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const outCtx = outCanvas.getContext("2d");
        if (outCtx) {
          outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
          outW = cropW;
          outH = cropH;
        }
      }
    }
  }

  const blob: Blob = await new Promise((resolve, reject) => {
    outCanvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("ไม่สามารถแปลงภาพเป็น PNG ได้"));
    }, "image/png");
  });

  const baseName = sourceFile.name.replace(/\.[^.]+$/, "");
  const outFile = new File([blob], `${baseName}.png`, { type: "image/png" });
  const previewUrl = URL.createObjectURL(blob);

  return {
    file: outFile,
    previewUrl,
    originalPreviewUrl,
    hadBackground,
    backgroundRemoved,
    originalWidth: w,
    originalHeight: h,
    outputWidth: outW,
    outputHeight: outH,
  };
}
