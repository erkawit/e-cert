/**
 * Client-side signature recoloring. The ink becomes the chosen color while its
 * transparency is kept, so anti-aliased pen strokes stay smooth. Opaque images
 * (e.g. JPG scans) use darkness as transparency, so the paper drops out.
 */
const cache = new Map<string, Promise<string>>();

async function recolor(url: string, hex: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bitmap = await createImageBitmap(await res.blob());
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  let hasTransparency = false;
  for (let i = 3; i < px.length; i += 4) {
    if (px[i] < 250) {
      hasTransparency = true;
      break;
    }
  }

  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  for (let i = 0; i < px.length; i += 4) {
    if (!hasTransparency) {
      px[i + 3] = 255 - (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    }
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** Returns a PNG data URL in the given color, or the original URL when no color is set. */
export async function getColoredSignatureUrl(
  url: string,
  color?: string | null
): Promise<string> {
  if (!url || !color || !/^#[0-9a-fA-F]{6}$/.test(color)) return url;
  const key = `${color}|${url}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = recolor(url, color);
    cache.set(key, pending);
  }
  try {
    return await pending;
  } catch {
    cache.delete(key);
    return url;
  }
}
