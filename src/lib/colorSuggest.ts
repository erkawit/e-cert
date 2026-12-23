export interface ColorSwatch {
  hex: string;
  label: string;
  recommended?: boolean;
}

export interface ColorPaletteSuggestion {
  tone: "light" | "mid" | "dark";
  toneLabel: string;
  bgSampleHex: string;
  swatches: ColorSwatch[];
}

export const DEFAULT_LIGHT_PALETTE: ColorPaletteSuggestion = {
  tone: "light",
  toneLabel: "พื้นหลังโทนสว่าง",
  bgSampleHex: "#f8fafc",
  swatches: [
    { hex: "#0b2a5b", label: "น้ำเงินกรมท่า (มาตรฐานราชการ)", recommended: true },
    { hex: "#1d2433", label: "เทาเข้มสุขุม" },
    { hex: "#8a6518", label: "ทองเข้มหรูหรา" },
    { hex: "#991b1b", label: "แดงเลือดหมู" },
    { hex: "#14532d", label: "เขียวเข้ม" },
    { hex: "#4c1d95", label: "ม่วงเข้ม" },
  ],
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const srgb = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

function dedupeSwatches(list: ColorSwatch[], max = 6): ColorSwatch[] {
  const seen = new Set<string>();
  const out: ColorSwatch[] = [];
  for (const item of list) {
    const key = item.hex.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Analyzes a certificate background image URL in the browser and returns
 * high-contrast, visually harmonious font color recommendations.
 */
export function analyzeBackgroundColors(
  imageUrl: string
): Promise<ColorPaletteSuggestion> {
  if (!imageUrl || typeof document === "undefined") {
    return Promise.resolve(DEFAULT_LIGHT_PALETTE);
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(imageUrl)) {
      img.crossOrigin = "anonymous";
    }

    img.onload = () => {
      try {
        const w = 96;
        const h = 68;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(DEFAULT_LIGHT_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumLum = 0;
        let centerCount = 0;

        // Quantized hue buckets to find dominant decorative theme color
        const hueBuckets = new Map<
          number,
          { count: number; sumH: number; sumS: number; sumL: number }
        >();

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a < 128) continue;

            // Sample center text area for true background brightness
            const inCenter =
              x >= w * 0.2 && x <= w * 0.8 && y >= h * 0.24 && y <= h * 0.78;
            if (inCenter) {
              sumR += r;
              sumG += g;
              sumB += b;
              sumLum += relativeLuminance(r, g, b);
              centerCount++;
            }

            // Collect saturated pixels across full image for harmonious theme hue
            const [hue, sat, lig] = rgbToHsl(r, g, b);
            if (sat >= 0.22 && lig >= 0.12 && lig <= 0.86) {
              const bucket = Math.floor(hue / 20) % 18;
              const prev = hueBuckets.get(bucket) || {
                count: 0,
                sumH: 0,
                sumS: 0,
                sumL: 0,
              };
              hueBuckets.set(bucket, {
                count: prev.count + 1,
                sumH: prev.sumH + hue,
                sumS: prev.sumS + sat,
                sumL: prev.sumL + lig,
              });
            }
          }
        }

        if (centerCount === 0) {
          resolve(DEFAULT_LIGHT_PALETTE);
          return;
        }

        const avgR = sumR / centerCount;
        const avgG = sumG / centerCount;
        const avgB = sumB / centerCount;
        const avgLum = sumLum / centerCount;
        const bgSampleHex = rgbToHex(avgR, avgG, avgB);

        // Find dominant theme hue if any
        let bestBucket: { count: number; sumH: number; sumS: number; sumL: number } | null =
          null;
        for (const bucket of hueBuckets.values()) {
          if (!bestBucket || bucket.count > bestBucket.count) {
            bestBucket = bucket;
          }
        }
        const hasThemeHue = bestBucket !== null && bestBucket.count >= 40;
        const themeH = hasThemeHue ? bestBucket!.sumH / bestBucket!.count : 217;
        const themeS = hasThemeHue
          ? clamp(bestBucket!.sumS / bestBucket!.count, 0.45, 0.82)
          : 0.72;

        // DARK BACKGROUND -> recommend crisp light & gold colors
        if (avgLum < 0.35) {
          const [tr, tg, tb] = hslToRgb(themeH, clamp(themeS, 0.45, 0.85), 0.86);
          const themeTint = rgbToHex(tr, tg, tb);
          const list: ColorSwatch[] = [
            { hex: "#ffffff", label: "ขาวบริสุทธิ์ (อ่านชัดที่สุด)", recommended: true },
            { hex: "#f5d076", label: "ทองแชมเปญ (หรูหรา)" },
            { hex: "#fef3c7", label: "ครีมสว่าง" },
            ...(hasThemeHue
              ? [{ hex: themeTint, label: "โทนอ่อนเข้ากับภาพพื้นหลัง" }]
              : []),
            { hex: "#dbeafe", label: "ฟ้าอ่อน" },
            { hex: "#e2e8f0", label: "เงินอ่อน" },
          ];
          resolve({
            tone: "dark",
            toneLabel: "พื้นหลังโทนเข้ม",
            bgSampleHex,
            swatches: dedupeSwatches(list),
          });
          return;
        }

        // MID-TONE BACKGROUND -> recommend very light + very dark high-contrast pairs
        if (avgLum < 0.62) {
          const list: ColorSwatch[] = [
            { hex: "#ffffff", label: "ขาวบริสุทธิ์ (ตัดกับพื้นหลังชัด)", recommended: true },
            { hex: "#0b2a5b", label: "น้ำเงินกรมท่าเข้ม" },
            { hex: "#111827", label: "ดำเข้ม" },
            { hex: "#fde68a", label: "ทองสว่าง" },
            { hex: "#fef9c3", label: "ครีมอ่อน" },
            { hex: "#7f1d1d", label: "แดงเข้ม" },
          ];
          resolve({
            tone: "mid",
            toneLabel: "พื้นหลังโทนกลาง",
            bgSampleHex,
            swatches: dedupeSwatches(list),
          });
          return;
        }

        // LIGHT BACKGROUND -> extract deep rich harmonious shade + regal darks
        const [dr, dg, db] = hslToRgb(themeH, clamp(themeS, 0.5, 0.85), 0.24);
        const themeShade = rgbToHex(dr, dg, db);
        const list: ColorSwatch[] = [
          ...(hasThemeHue
            ? [{ hex: themeShade, label: "โทนเข้มเข้ากับภาพพื้นหลัง", recommended: true }]
            : []),
          { hex: "#0b2a5b", label: "น้ำเงินกรมท่า (มาตรฐานราชการ)", recommended: !hasThemeHue },
          { hex: "#1d2433", label: "เทาเข้มสุขุม" },
          { hex: "#8a6518", label: "ทองเข้มหรูหรา" },
          { hex: "#991b1b", label: "แดงเลือดหมู" },
          { hex: "#14532d", label: "เขียวเข้ม" },
          { hex: "#4c1d95", label: "ม่วงเข้ม" },
        ];
        resolve({
          tone: "light",
          toneLabel: "พื้นหลังโทนสว่าง",
          bgSampleHex,
          swatches: dedupeSwatches(list),
        });
      } catch {
        // Canvas tainted or unreadable -> fall back safely
        resolve(DEFAULT_LIGHT_PALETTE);
      }
    };

    img.onerror = () => resolve(DEFAULT_LIGHT_PALETTE);
    img.src = imageUrl;
  });
}
