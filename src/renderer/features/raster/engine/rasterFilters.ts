import type {
  BlendMode,
  ColorDistributionEntry,
  HistogramData,
  ImageStatisticsData,
  NormalizedRect,
  SelectionMaskPayload,
} from "@shared/types/vectorforge";

const imageCache = new Map<string, HTMLImageElement>();

export async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  if (imageCache.has(src)) {
    const cached = imageCache.get(src)!;
    if (cached.complete && cached.naturalWidth > 0) return cached;
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (src.startsWith("http://") || src.startsWith("https://")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load image resource: ${src.slice(0, 96)}`));
    img.src = src;
  });
}

export async function extractRegionDataUrl(
  rootSrc: string,
  bounds: NormalizedRect,
  maxDim = 720
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadHtmlImage(rootSrc);
  const sx = Math.max(0, Math.floor(bounds.x * img.naturalWidth));
  const sy = Math.max(0, Math.floor(bounds.y * img.naturalHeight));
  const sw = Math.max(8, Math.floor(bounds.width * img.naturalWidth));
  const sh = Math.max(8, Math.floor(bounds.height * img.naturalHeight));

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const tw = Math.max(8, Math.round(sw * scale));
  const th = Math.max(8, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
  return { dataUrl: canvas.toDataURL("image/png"), width: tw, height: th };
}

export async function dataUrlToImageData(dataUrl: string, maxDim = 480): Promise<ImageData> {
  const img = await loadHtmlImage(dataUrl);
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function imageDataToDataUrl(imgData: ImageData): string {
  const canvas = document.createElement("canvas");
  canvas.width = imgData.width;
  canvas.height = imgData.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL("image/png");
}

export function maskDataToImageData(mask: Uint8Array, w: number, h: number): ImageData {
  const out = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = mask[i] ?? 0;
    const p = i * 4;
    out.data[p] = v;
    out.data[p + 1] = v;
    out.data[p + 2] = v;
    out.data[p + 3] = 255;
  }
  return out;
}

export function imageDataToMask(src: ImageData): Uint8Array {
  const mask = new Uint8Array(src.width * src.height);
  const s = src.data;
  for (let i = 0; i < mask.length; i++) {
    const p = i * 4;
    mask[i] = Math.round((0.299 * s[p] + 0.587 * s[p + 1] + 0.114 * s[p + 2]) * (s[p + 3] / 255));
  }
  return mask;
}

export function buildMaskPayload(
  mask: Uint8Array,
  w: number,
  h: number,
  previewTint?: ImageData
): SelectionMaskPayload {
  let active = 0;
  let minX = w, minY = h, maxX = 0, maxY = 0;
  const out = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = mask[i] ?? 0;
      const p = i * 4;
      if (v > 127) {
        active++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (previewTint) {
        const alpha = v / 255;
        out.data[p] = Math.round(previewTint.data[p] * (1 - alpha * 0.55) + 245 * alpha * 0.55);
        out.data[p + 1] = Math.round(previewTint.data[p + 1] * (1 - alpha * 0.55) + 158 * alpha * 0.55);
        out.data[p + 2] = Math.round(previewTint.data[p + 2] * (1 - alpha * 0.55) + 11 * alpha * 0.55);
        out.data[p + 3] = 255;
      } else {
        out.data[p] = v;
        out.data[p + 1] = v;
        out.data[p + 2] = v;
        out.data[p + 3] = 255;
      }
    }
  }
  const hasAny = active > 0;
  return {
    width: w,
    height: h,
    data: mask,
    coveragePercent: Math.round((active / Math.max(1, w * h)) * 1000) / 10,
    previewDataUrl: imageDataToDataUrl(out),
    bounds: hasAny
      ? {
          x: minX / w,
          y: minY / h,
          width: Math.max(0.02, (maxX - minX + 1) / w),
          height: Math.max(0.02, (maxY - minY + 1) / h),
        }
      : { x: 0, y: 0, width: 1, height: 1 },
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [255, 255, 255];
}

// ============================================================
// ANALYSIS
// ============================================================

export function computeHistogram(imgData: ImageData): HistogramData {
  const bins = 32;
  const r = new Array<number>(bins).fill(0);
  const g = new Array<number>(bins).fill(0);
  const b = new Array<number>(bins).fill(0);
  const luma = new Array<number>(bins).fill(0);
  const data = imgData.data;
  const step = Math.max(1, Math.floor(data.length / (4 * 4000)));
  for (let i = 0; i < data.length; i += 4 * step) {
    if (data[i + 3] < 16) continue;
    const rv = data[i];
    const gv = data[i + 1];
    const bv = data[i + 2];
    const lv = 0.299 * rv + 0.587 * gv + 0.114 * bv;
    r[Math.min(bins - 1, (rv * bins) >> 8)]++;
    g[Math.min(bins - 1, (gv * bins) >> 8)]++;
    b[Math.min(bins - 1, (bv * bins) >> 8)]++;
    luma[Math.min(bins - 1, (lv * bins) >> 8)]++;
  }
  const maxVal = Math.max(1, ...r, ...g, ...b, ...luma);
  return {
    r: r.map((v) => v / maxVal),
    g: g.map((v) => v / maxVal),
    b: b.map((v) => v / maxVal),
    luma: luma.map((v) => v / maxVal),
  };
}

export function computeImageStatistics(src: ImageData): ImageStatisticsData {
  const d = src.data;
  const total = src.width * src.height;
  let sr = 0, sg = 0, sb = 0, sl = 0, sl2 = 0;
  let minL = 255, maxL = 0, transparent = 0;
  const unique = new Set<number>();
  const sampleStep = Math.max(1, Math.floor(total / 3000));

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (d[p + 3] < 16) transparent++;
    const rv = d[p], gv = d[p + 1], bv = d[p + 2];
    const l = 0.299 * rv + 0.587 * gv + 0.114 * bv;
    sr += rv;
    sg += gv;
    sb += bv;
    sl += l;
    sl2 += l * l;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
    if (i % sampleStep === 0) {
      unique.add(((rv >> 4) << 8) | ((gv >> 4) << 4) | (bv >> 4));
    }
  }
  const meanL = sl / Math.max(1, total);
  const variance = Math.max(0, sl2 / Math.max(1, total) - meanL * meanL);
  return {
    width: src.width,
    height: src.height,
    meanR: Math.round((sr / Math.max(1, total)) * 10) / 10,
    meanG: Math.round((sg / Math.max(1, total)) * 10) / 10,
    meanB: Math.round((sb / Math.max(1, total)) * 10) / 10,
    meanLuma: Math.round(meanL * 10) / 10,
    stdLuma: Math.round(Math.sqrt(variance) * 10) / 10,
    minLuma: Math.round(minL),
    maxLuma: Math.round(maxL),
    transparentPercent: Math.round((transparent / Math.max(1, total)) * 1000) / 10,
    uniqueColorsSample: unique.size,
  };
}

export function computeColorDistribution(src: ImageData, buckets = 6): ColorDistributionEntry[] {
  const counts = new Map<string, number>();
  const s = src.data;
  const step = Math.max(1, Math.floor(s.length / (4 * 2500)));
  let total = 0;
  for (let i = 0; i < s.length; i += 4 * step) {
    if (s[i + 3] < 20) continue;
    const rq = Math.min(255, Math.round(s[i] / 32) * 32);
    const gq = Math.min(255, Math.round(s[i + 1] / 32) * 32);
    const bq = Math.min(255, Math.round(s[i + 2] / 32) * 32);
    const hex = `#${rq.toString(16).padStart(2, "0")}${gq.toString(16).padStart(2, "0")}${bq.toString(16).padStart(2, "0")}`;
    counts.set(hex, (counts.get(hex) || 0) + 1);
    total++;
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, buckets)
    .map(([hex, count]) => ({
      hex,
      count,
      percent: Math.round((count / Math.max(1, total)) * 1000) / 10,
    }));
}

// ============================================================
// COLOR ADJUSTMENTS
// ============================================================

export function applyBrightness(src: ImageData, brightness: number): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  const off = brightness * 2.0;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] + off);
    d[i + 1] = clampByte(s[i + 1] + off);
    d[i + 2] = clampByte(s[i + 2] + off);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyContrast(src: ImageData, contrast: number): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  const factor = (259 * (contrast + 255)) / (255 * (259 - Math.min(258, Math.max(-255, contrast))));
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(factor * (s[i] - 128) + 128);
    d[i + 1] = clampByte(factor * (s[i + 1] - 128) + 128);
    d[i + 2] = clampByte(factor * (s[i + 2] - 128) + 128);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyContrastBrightness(src: ImageData, contrast: number, brightness: number): ImageData {
  return applyBrightness(applyContrast(src, contrast), brightness * 0.8);
}

export function applyExposure(src: ImageData, ev: number): ImageData {
  const mult = Math.pow(2, ev);
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] * mult);
    d[i + 1] = clampByte(s[i + 1] * mult);
    d[i + 2] = clampByte(s[i + 2] * mult);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyGamma(src: ImageData, gamma: number): ImageData {
  const inv = 1 / Math.max(0.1, gamma);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = clampByte(Math.pow(i / 255, inv) * 255);
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = lut[s[i]];
    d[i + 1] = lut[s[i + 1]];
    d[i + 2] = lut[s[i + 2]];
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyLevelsGamma(
  src: ImageData,
  blackPoint: number,
  whitePoint: number,
  gamma: number
): ImageData {
  const span = Math.max(1, whitePoint - blackPoint);
  const invGamma = 1 / Math.max(0.2, gamma);
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const norm = Math.max(0, Math.min(1, (i - blackPoint) / span));
    lut[i] = clampByte(Math.pow(norm, invGamma) * 255);
  }
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = lut[s[i]];
    d[i + 1] = lut[s[i + 1]];
    d[i + 2] = lut[s[i + 2]];
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyCurves(src: ImageData, shadows: number, midtones: number, highlights: number): ImageData {
  // Smooth quadratic Hermite-style curve through 0, 64, 128, 192, 255
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const wS = Math.exp(-Math.pow((t - 0.25) / 0.22, 2));
    const wM = Math.exp(-Math.pow((t - 0.5) / 0.26, 2));
    const wH = Math.exp(-Math.pow((t - 0.78) / 0.22, 2));
    lut[i] = clampByte(i + wS * shadows + wM * midtones + wH * highlights);
  }
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = lut[s[i]];
    d[i + 1] = lut[s[i + 1]];
    d[i + 2] = lut[s[i + 2]];
    d[i + 3] = s[i + 3];
  }
  return out;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

export function applyHueShift(src: ImageData, degrees: number): ImageData {
  const shift = ((degrees % 360) + 360) / 360;
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const [h, sat, l] = rgbToHsl(s[i], s[i + 1], s[i + 2]);
    const [r, g, b] = hslToRgb((h + shift) % 1, sat, l);
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = s[i + 3];
  }
  return out;
}

export function applySaturation(src: ImageData, amount: number): ImageData {
  const factor = 1 + amount / 100;
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const l = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
    d[i] = clampByte(l + (s[i] - l) * factor);
    d[i + 1] = clampByte(l + (s[i + 1] - l) * factor);
    d[i + 2] = clampByte(l + (s[i + 2] - l) * factor);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyVibrance(src: ImageData, amount: number): ImageData {
  const amt = amount / 100;
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const r = s[i], g = s[i + 1], b = s[i + 2];
    const max = Math.max(r, g, b);
    const avg = (r + g + b) / 3;
    const boost = ((Math.abs(max - avg) * 2) / 255) * -amt + amt;
    const factor = 1 + Math.max(-1, Math.min(1.5, boost));
    d[i] = clampByte(avg + (r - avg) * factor);
    d[i + 1] = clampByte(avg + (g - avg) * factor);
    d[i + 2] = clampByte(avg + (b - avg) * factor);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyWhiteBalance(src: ImageData, temperature: number, tint: number): ImageData {
  const t = temperature * 0.7;
  const gShift = tint * 0.5;
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] + t);
    d[i + 1] = clampByte(s[i + 1] + gShift);
    d[i + 2] = clampByte(s[i + 2] - t);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyInvert(src: ImageData): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = 255 - s[i];
    d[i + 1] = 255 - s[i + 1];
    d[i + 2] = 255 - s[i + 2];
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyGrayscale(src: ImageData): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const l = clampByte(0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2]);
    d[i] = l; d[i + 1] = l; d[i + 2] = l; d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyColorBalance(
  src: ImageData,
  rShift: number,
  gShift: number,
  bShift: number
): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] + rShift);
    d[i + 1] = clampByte(s[i + 1] + gShift);
    d[i + 2] = clampByte(s[i + 2] + bShift);
    d[i + 3] = s[i + 3];
  }
  return out;
}

// ============================================================
// FILTERS
// ============================================================

export function applyBoxBlur(src: ImageData, radius: number): ImageData {
  const r = Math.max(0, Math.min(8, Math.round(radius)));
  if (r === 0) return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const { width: w, height: h, data: s } = src;
  const tmp = new Uint8ClampedArray(s.length);
  const out = new ImageData(w, h);
  const d = out.data;
  const win = r * 2 + 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let kx = -r; kx <= r; kx++) {
        const px = Math.max(0, Math.min(w - 1, x + kx));
        const idx = (y * w + px) * 4;
        sr += s[idx]; sg += s[idx + 1]; sb += s[idx + 2]; sa += s[idx + 3];
      }
      const o = (y * w + x) * 4;
      tmp[o] = sr / win; tmp[o + 1] = sg / win; tmp[o + 2] = sb / win; tmp[o + 3] = sa / win;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let ky = -r; ky <= r; ky++) {
        const py = Math.max(0, Math.min(h - 1, y + ky));
        const idx = (py * w + x) * 4;
        sr += tmp[idx]; sg += tmp[idx + 1]; sb += tmp[idx + 2]; sa += tmp[idx + 3];
      }
      const o = (y * w + x) * 4;
      d[o] = sr / win; d[o + 1] = sg / win; d[o + 2] = sb / win; d[o + 3] = sa / win;
    }
  }
  return out;
}

export function applyGaussianBlur(src: ImageData, radius: number): ImageData {
  const r = Math.max(0, Math.min(10, Math.round(radius)));
  if (r === 0) return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const sigma = Math.max(0.5, r / 2);
  const kernel: number[] = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel.push(w);
    sum += w;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;

  const { width: w, height: h, data: s } = src;
  const tmp = new Float32Array(s.length);
  const out = new ImageData(w, h);
  const d = out.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let k = -r; k <= r; k++) {
        const px = Math.max(0, Math.min(w - 1, x + k));
        const idx = (y * w + px) * 4;
        const kw = kernel[k + r];
        sr += s[idx] * kw; sg += s[idx + 1] * kw; sb += s[idx + 2] * kw; sa += s[idx + 3] * kw;
      }
      const o = (y * w + x) * 4;
      tmp[o] = sr; tmp[o + 1] = sg; tmp[o + 2] = sb; tmp[o + 3] = sa;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let k = -r; k <= r; k++) {
        const py = Math.max(0, Math.min(h - 1, y + k));
        const idx = (py * w + x) * 4;
        const kw = kernel[k + r];
        sr += tmp[idx] * kw; sg += tmp[idx + 1] * kw; sb += tmp[idx + 2] * kw; sa += tmp[idx + 3] * kw;
      }
      const o = (y * w + x) * 4;
      d[o] = clampByte(sr); d[o + 1] = clampByte(sg); d[o + 2] = clampByte(sb); d[o + 3] = clampByte(sa);
    }
  }
  return out;
}

export function applyMedianBlur(src: ImageData, radius: number): ImageData {
  const r = Math.max(1, Math.min(2, Math.round(radius)));
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const size = (2 * r + 1) * (2 * r + 1);
  const rs = new Uint8Array(size);
  const gs = new Uint8Array(size);
  const bs = new Uint8Array(size);
  const mid = size >> 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let k = 0;
      for (let ky = -r; ky <= r; ky++) {
        const py = Math.max(0, Math.min(h - 1, y + ky));
        for (let kx = -r; kx <= r; kx++) {
          const px = Math.max(0, Math.min(w - 1, x + kx));
          const idx = (py * w + px) * 4;
          rs[k] = s[idx]; gs[k] = s[idx + 1]; bs[k] = s[idx + 2];
          k++;
        }
      }
      rs.sort(); gs.sort(); bs.sort();
      const o = (y * w + x) * 4;
      d[o] = rs[mid]; d[o + 1] = gs[mid]; d[o + 2] = bs[mid]; d[o + 3] = s[o + 3];
    }
  }
  return out;
}

export function applyBilateralFilter(src: ImageData, strength: number): ImageData {
  if (strength <= 0) return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const sigmaColor = Math.max(10, strength * 22);
  const denomColor = 2 * sigmaColor * sigmaColor;
  const denomSpace = 2 * 2.2 * 2.2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const cr = s[idx], cg = s[idx + 1], cb = s[idx + 2];
      let sr = 0, sg = 0, sb = 0, wSum = 0;
      for (let ky = -2; ky <= 2; ky++) {
        const py = Math.max(0, Math.min(h - 1, y + ky));
        for (let kx = -2; kx <= 2; kx++) {
          const px = Math.max(0, Math.min(w - 1, x + kx));
          const nIdx = (py * w + px) * 4;
          const dr = s[nIdx] - cr, dg = s[nIdx + 1] - cg, db = s[nIdx + 2] - cb;
          const cDist = dr * dr + dg * dg + db * db;
          const sDist = kx * kx + ky * ky;
          const wt = Math.exp(-cDist / denomColor - sDist / denomSpace);
          sr += s[nIdx] * wt; sg += s[nIdx + 1] * wt; sb += s[nIdx + 2] * wt;
          wSum += wt;
        }
      }
      d[idx] = clampByte(sr / wSum);
      d[idx + 1] = clampByte(sg / wSum);
      d[idx + 2] = clampByte(sb / wSum);
      d[idx + 3] = s[idx + 3];
    }
  }
  return out;
}

export function applyDenoise(src: ImageData, strength: number): ImageData {
  if (strength <= 0) return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const threshold = strength * 18;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const cr = s[idx], cg = s[idx + 1], cb = s[idx + 2];
      let sr = 0, sg = 0, sb = 0, count = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const px = Math.max(0, Math.min(w - 1, x + kx));
          const py = Math.max(0, Math.min(h - 1, y + ky));
          const nIdx = (py * w + px) * 4;
          const dist = Math.abs(s[nIdx] - cr) + Math.abs(s[nIdx + 1] - cg) + Math.abs(s[nIdx + 2] - cb);
          if (dist < threshold * 2.5) {
            sr += s[nIdx]; sg += s[nIdx + 1]; sb += s[nIdx + 2]; count++;
          }
        }
      }
      d[idx] = count ? sr / count : cr;
      d[idx + 1] = count ? sg / count : cg;
      d[idx + 2] = count ? sb / count : cb;
      d[idx + 3] = s[idx + 3];
    }
  }
  return out;
}

export function applyUnsharpMask(src: ImageData, amount: number, radius = 1): ImageData {
  if (amount <= 0) return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const blurred = applyGaussianBlur(src, radius);
  const out = new ImageData(src.width, src.height);
  const s = src.data, b = blurred.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] + amount * (s[i] - b[i]));
    d[i + 1] = clampByte(s[i + 1] + amount * (s[i + 1] - b[i + 1]));
    d[i + 2] = clampByte(s[i + 2] + amount * (s[i + 2] - b[i + 2]));
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applySharpen(src: ImageData, amount: number): ImageData {
  return applyUnsharpMask(src, amount, 1);
}

export function applyEmboss(src: ImageData, strength = 1): ImageData {
  const k = [
    -2 * strength, -1 * strength, 0,
    -1 * strength, 1, 1 * strength,
    0, 1 * strength, 2 * strength,
  ];
  return applyConvolution3x3(src, k, 128);
}

export function applyHighPass(src: ImageData, radius = 2): ImageData {
  const blurred = applyGaussianBlur(src, radius);
  const out = new ImageData(src.width, src.height);
  const s = src.data, b = blurred.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(s[i] - b[i] + 128);
    d[i + 1] = clampByte(s[i + 1] - b[i + 1] + 128);
    d[i + 2] = clampByte(s[i + 2] - b[i + 2] + 128);
    d[i + 3] = s[i + 3];
  }
  return out;
}

function applyConvolution3x3(src: ImageData, kernel: number[], bias = 0): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = bias, sg = bias, sb = bias;
      let ki = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const py = Math.max(0, Math.min(h - 1, y + ky));
        for (let kx = -1; kx <= 1; kx++) {
          const px = Math.max(0, Math.min(w - 1, x + kx));
          const idx = (py * w + px) * 4;
          const wt = kernel[ki++];
          sr += s[idx] * wt; sg += s[idx + 1] * wt; sb += s[idx + 2] * wt;
        }
      }
      const o = (y * w + x) * 4;
      d[o] = clampByte(sr); d[o + 1] = clampByte(sg); d[o + 2] = clampByte(sb); d[o + 3] = s[o + 3];
    }
  }
  return out;
}

export function applySobelEdgeDetect(src: ImageData, sensitivity: number): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    luma[i] = 0.299 * s[p] + 0.587 * s[p + 1] + 0.114 * s[p + 2];
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx =
        -luma[(y - 1) * w + (x - 1)] + luma[(y - 1) * w + (x + 1)] -
        2 * luma[y * w + (x - 1)] + 2 * luma[y * w + (x + 1)] -
        luma[(y + 1) * w + (x - 1)] + luma[(y + 1) * w + (x + 1)];
      const gy =
        -luma[(y - 1) * w + (x - 1)] - 2 * luma[(y - 1) * w + x] - luma[(y - 1) * w + (x + 1)] +
        luma[(y + 1) * w + (x - 1)] + 2 * luma[(y + 1) * w + x] + luma[(y + 1) * w + (x + 1)];
      const mag = clampByte(Math.sqrt(gx * gx + gy * gy) * sensitivity);
      const o = (y * w + x) * 4;
      d[o] = mag; d[o + 1] = mag; d[o + 2] = mag; d[o + 3] = 255;
    }
  }
  return out;
}

export function applyLaplacian(src: ImageData, gain = 1): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    luma[i] = 0.299 * s[p] + 0.587 * s[p + 1] + 0.114 * s[p + 2];
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const val =
        Math.abs(
          luma[(y - 1) * w + x] +
            luma[(y + 1) * w + x] +
            luma[y * w + (x - 1)] +
            luma[y * w + (x + 1)] -
            4 * luma[y * w + x]
        ) * gain * 2.2;
      const b = clampByte(val);
      const o = (y * w + x) * 4;
      d[o] = b; d[o + 1] = b; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  return out;
}

export function applyColorQuantization(src: ImageData, colorsCount: number): ImageData {
  const k = Math.max(2, Math.min(16, Math.round(colorsCount)));
  const s = src.data;
  const samples: Array<[number, number, number]> = [];
  const step = Math.max(1, Math.floor(s.length / (4 * 1200)));
  for (let i = 0; i < s.length; i += 4 * step) {
    if (s[i + 3] > 20) samples.push([s[i], s[i + 1], s[i + 2]]);
  }
  if (samples.length === 0) return new ImageData(new Uint8ClampedArray(s), src.width, src.height);

  samples.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const centroids: Array<[number, number, number]> = [];
  for (let i = 0; i < k; i++) {
    const idx = Math.min(samples.length - 1, Math.floor(((i + 0.5) / k) * samples.length));
    centroids.push([...samples[idx]]);
  }

  for (let iter = 0; iter < 5; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (const p of samples) {
      let best = 0, bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const dr = p[0] - centroids[c][0], dg = p[1] - centroids[c][1], db = p[2] - centroids[c][2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) { bestDist = dist; best = c; }
      }
      sums[best][0] += p[0]; sums[best][1] += p[1]; sums[best][2] += p[2]; sums[best][3] += 1;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c][3] > 0) {
        centroids[c][0] = sums[c][0] / sums[c][3];
        centroids[c][1] = sums[c][1] / sums[c][3];
        centroids[c][2] = sums[c][2] / sums[c][3];
      }
    }
  }

  const out = new ImageData(src.width, src.height);
  const d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    if (s[i + 3] < 16) { d[i + 3] = 0; continue; }
    let best = 0, bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      const dr = s[i] - centroids[c][0], dg = s[i + 1] - centroids[c][1], db = s[i + 2] - centroids[c][2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) { bestDist = dist; best = c; }
    }
    d[i] = Math.round(centroids[best][0]);
    d[i + 1] = Math.round(centroids[best][1]);
    d[i + 2] = Math.round(centroids[best][2]);
    d[i + 3] = s[i + 3];
  }
  return out;
}

// ============================================================
// THRESHOLD / SEGMENTATION
// ============================================================

export function applyThreshold(src: ImageData, threshold: number, invert: boolean): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const l = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
    const pass = invert ? l <= threshold : l >= threshold;
    const val = pass ? 255 : 0;
    d[i] = val; d[i + 1] = val; d[i + 2] = val; d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyAdaptiveThreshold(src: ImageData, blockSize = 7, cOffset = 6): ImageData {
  const r = Math.max(2, Math.min(10, Math.round(blockSize / 2)));
  const blurred = applyBoxBlur(src, r);
  const out = new ImageData(src.width, src.height);
  const s = src.data, b = blurred.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    const ls = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
    const lb = 0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2];
    const v = ls > lb - cOffset ? 255 : 0;
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyOtsuThreshold(src: ImageData, invert = false): { image: ImageData; threshold: number } {
  const hist = new Uint32Array(256);
  const s = src.data;
  const total = src.width * src.height;
  for (let i = 0; i < s.length; i += 4) {
    const l = clampByte(0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2]);
    hist[l]++;
  }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, varMax = 0, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > varMax) {
      varMax = varBetween;
      threshold = t;
    }
  }
  return { image: applyThreshold(src, threshold, invert), threshold };
}

export function applyColorRangeMask(
  src: ImageData,
  hexColor: string,
  tolerance: number
): SelectionMaskPayload {
  const [tr, tg, tb] = parseHexColor(hexColor);
  const tolSq = tolerance * tolerance * 3;
  const mask = new Uint8Array(src.width * src.height);
  const s = src.data;
  for (let i = 0; i < mask.length; i++) {
    const p = i * 4;
    const dr = s[p] - tr, dg = s[p + 1] - tg, db = s[p + 2] - tb;
    mask[i] = dr * dr + dg * dg + db * db <= tolSq ? 255 : 0;
  }
  return buildMaskPayload(mask, src.width, src.height, src);
}

export function applyBackgroundRemoval(src: ImageData, tolerance: number): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(new Uint8ClampedArray(s), w, h);
  const d = out.data;
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  let br = 0, bg = 0, bb = 0;
  for (const idx of corners) {
    br += s[idx]; bg += s[idx + 1]; bb += s[idx + 2];
  }
  br /= 4; bg /= 4; bb /= 4;
  const tolSq = tolerance * tolerance * 3;
  for (let i = 0; i < d.length; i += 4) {
    const dr = d[i] - br, dg = d[i + 1] - bg, db = d[i + 2] - bb;
    const distSq = dr * dr + dg * dg + db * db;
    if (distSq < tolSq) {
      d[i + 3] = 0;
    } else if (distSq < tolSq * 1.4) {
      d[i + 3] = Math.round(d[i + 3] * ((distSq - tolSq) / (tolSq * 0.4)));
    }
  }
  return out;
}

export function applyConnectedComponents(src: ImageData, threshold = 128): { image: ImageData; count: number } {
  const { width: w, height: h, data: s } = src;
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  let nextLabel = 1;

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const luma = 0.299 * s[p] + 0.587 * s[p + 1] + 0.114 * s[p + 2];
    if (luma < threshold || labels[i] !== 0) continue;
    let head = 0, tail = 0;
    queue[tail++] = i;
    labels[i] = nextLabel;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % w, cy = Math.floor(cur / w);
      const nbs = [
        cx > 0 ? cur - 1 : -1,
        cx < w - 1 ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy < h - 1 ? cur + w : -1,
      ];
      for (const nb of nbs) {
        if (nb >= 0 && labels[nb] === 0) {
          const np = nb * 4;
          const nl = 0.299 * s[np] + 0.587 * s[np + 1] + 0.114 * s[np + 2];
          if (nl >= threshold) {
            labels[nb] = nextLabel;
            queue[tail++] = nb;
          }
        }
      }
    }
    nextLabel++;
  }

  const out = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const lbl = labels[i];
    const p = i * 4;
    if (lbl === 0) {
      out.data[p] = 15; out.data[p + 1] = 17; out.data[p + 2] = 21; out.data[p + 3] = 255;
    } else {
      const hue = ((lbl * 137.508) % 360) / 360;
      const [r, g, b] = hslToRgb(hue, 0.72, 0.56);
      out.data[p] = r; out.data[p + 1] = g; out.data[p + 2] = b; out.data[p + 3] = 255;
    }
  }
  return { image: out, count: nextLabel - 1 };
}

export function createSelectionMaskFromMagicWand(
  src: ImageData,
  seedXNorm: number,
  seedYNorm: number,
  tolerance: number
): SelectionMaskPayload {
  const { width: w, height: h, data: s } = src;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(seedXNorm * w)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(seedYNorm * h)));
  const seedIdx = (sy * w + sx) * 4;
  const sr = s[seedIdx], sg = s[seedIdx + 1], sb = s[seedIdx + 2];

  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  queue[tail++] = sy * w + sx;
  mask[sy * w + sx] = 255;

  const tolSq = tolerance * tolerance * 3;
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w, cy = Math.floor(cur / w);
    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx < w - 1 ? cur + 1 : -1,
      cy > 0 ? cur - w : -1,
      cy < h - 1 ? cur + w : -1,
    ];
    for (const nb of neighbors) {
      if (nb >= 0 && !mask[nb]) {
        const p = nb * 4;
        const dr = s[p] - sr, dg = s[p + 1] - sg, db = s[p + 2] - sb;
        if (dr * dr + dg * dg + db * db <= tolSq) {
          mask[nb] = 255;
          queue[tail++] = nb;
        }
      }
    }
  }

  return buildMaskPayload(mask, w, h, src);
}

// ============================================================
// MORPHOLOGY
// ============================================================

export function applyMorphology(
  src: ImageData,
  mode: "erosion" | "dilation" | "opening" | "closing" | "gradient",
  radius = 1
): ImageData {
  const r = Math.max(1, Math.min(3, Math.round(radius)));
  const morphPass = (img: ImageData, op: "erode" | "dilate"): ImageData => {
    const { width: w, height: h, data: s } = img;
    const out = new ImageData(w, h);
    const d = out.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let br = op === "erode" ? 255 : 0;
        let bg = op === "erode" ? 255 : 0;
        let bb = op === "erode" ? 255 : 0;
        for (let ky = -r; ky <= r; ky++) {
          const py = Math.max(0, Math.min(h - 1, y + ky));
          for (let kx = -r; kx <= r; kx++) {
            const px = Math.max(0, Math.min(w - 1, x + kx));
            const idx = (py * w + px) * 4;
            if (op === "erode") {
              if (s[idx] < br) br = s[idx];
              if (s[idx + 1] < bg) bg = s[idx + 1];
              if (s[idx + 2] < bb) bb = s[idx + 2];
            } else {
              if (s[idx] > br) br = s[idx];
              if (s[idx + 1] > bg) bg = s[idx + 1];
              if (s[idx + 2] > bb) bb = s[idx + 2];
            }
          }
        }
        const o = (y * w + x) * 4;
        d[o] = br; d[o + 1] = bg; d[o + 2] = bb; d[o + 3] = s[o + 3];
      }
    }
    return out;
  };

  if (mode === "erosion") return morphPass(src, "erode");
  if (mode === "dilation") return morphPass(src, "dilate");
  if (mode === "opening") return morphPass(morphPass(src, "erode"), "dilate");
  if (mode === "closing") return morphPass(morphPass(src, "dilate"), "erode");

  const dil = morphPass(src, "dilate");
  const ero = morphPass(src, "erode");
  const out = new ImageData(src.width, src.height);
  for (let i = 0; i < src.data.length; i += 4) {
    out.data[i] = Math.abs(dil.data[i] - ero.data[i]);
    out.data[i + 1] = Math.abs(dil.data[i + 1] - ero.data[i + 1]);
    out.data[i + 2] = Math.abs(dil.data[i + 2] - ero.data[i + 2]);
    out.data[i + 3] = src.data[i + 3];
  }
  return out;
}

// ============================================================
// IMAGE TRANSFORMS
// ============================================================

export function applyCrop(
  src: ImageData,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number
): ImageData {
  const sx = Math.max(0, Math.min(src.width - 8, Math.floor((xPct / 100) * src.width)));
  const sy = Math.max(0, Math.min(src.height - 8, Math.floor((yPct / 100) * src.height)));
  const sw = Math.max(8, Math.min(src.width - sx, Math.floor((wPct / 100) * src.width)));
  const sh = Math.max(8, Math.min(src.height - sy, Math.floor((hPct / 100) * src.height)));
  const canvas = document.createElement("canvas");
  canvas.width = src.width; canvas.height = src.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(src, 0, 0);
  const out = document.createElement("canvas");
  out.width = sw; out.height = sh;
  out.getContext("2d")!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.getContext("2d")!.getImageData(0, 0, sw, sh);
}

export function applyResize(src: ImageData, scale: number): ImageData {
  const s = Math.max(0.25, Math.min(2.0, scale));
  const w = Math.max(8, Math.round(src.width * s));
  const h = Math.max(8, Math.round(src.height * s));
  const srcC = document.createElement("canvas");
  srcC.width = src.width; srcC.height = src.height;
  srcC.getContext("2d")!.putImageData(src, 0, 0);
  const outC = document.createElement("canvas");
  outC.width = w; outC.height = h;
  const ctx = outC.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(srcC, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function applyRotate(src: ImageData, degrees: number): ImageData {
  const rad = (degrees * Math.PI) / 180;
  const srcC = document.createElement("canvas");
  srcC.width = src.width; srcC.height = src.height;
  srcC.getContext("2d")!.putImageData(src, 0, 0);
  const outC = document.createElement("canvas");
  outC.width = src.width; outC.height = src.height;
  const ctx = outC.getContext("2d")!;
  ctx.translate(src.width / 2, src.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(srcC, -src.width / 2, -src.height / 2);
  return ctx.getImageData(0, 0, src.width, src.height);
}

export function applyFlip(src: ImageData, horizontal: boolean, vertical: boolean): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    const sy = vertical ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const sx = horizontal ? w - 1 - x : x;
      const si = (sy * w + sx) * 4;
      const di = (y * w + x) * 4;
      d[di] = s[si]; d[di + 1] = s[si + 1]; d[di + 2] = s[si + 2]; d[di + 3] = s[si + 3];
    }
  }
  return out;
}

export function applyTranslate(src: ImageData, dx: number, dy: number): ImageData {
  const srcC = document.createElement("canvas");
  srcC.width = src.width; srcC.height = src.height;
  srcC.getContext("2d")!.putImageData(src, 0, 0);
  const outC = document.createElement("canvas");
  outC.width = src.width; outC.height = src.height;
  const ctx = outC.getContext("2d")!;
  ctx.drawImage(srcC, dx, dy);
  return ctx.getImageData(0, 0, src.width, src.height);
}

export function applyPerspectiveShear(src: ImageData, tiltX: number, tiltY: number): ImageData {
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const d = out.data;
  const kx = tiltX * 0.004;
  const ky = tiltY * 0.004;
  for (let y = 0; y < h; y++) {
    const ny = (y / h - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const nx = (x / w - 0.5) * 2;
      const denom = Math.max(0.35, 1 + nx * kx + ny * ky);
      const sx = Math.round(((nx / denom) * 0.5 + 0.5) * w);
      const sy = Math.round(((ny / denom) * 0.5 + 0.5) * h);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        const si = (sy * w + sx) * 4;
        const di = (y * w + x) * 4;
        d[di] = s[si]; d[di + 1] = s[si + 1]; d[di + 2] = s[si + 2]; d[di + 3] = s[si + 3];
      }
    }
  }
  return out;
}

// ============================================================
// COMPOSITING
// ============================================================

export function applyBlendImages(
  base: ImageData,
  top: ImageData,
  mode: BlendMode,
  opacity: number
): ImageData {
  const { width: w, height: h } = base;
  const op = Math.max(0, Math.min(1, opacity));
  const out = new ImageData(w, h);
  const a = base.data;
  const b = top.data;
  const d = out.data;
  const sameSize = top.width === w && top.height === h;

  const blendChan = (bv: number, tv: number): number => {
    const bn = bv / 255, tn = tv / 255;
    switch (mode) {
      case "multiply": return bn * tn * 255;
      case "screen": return (1 - (1 - bn) * (1 - tn)) * 255;
      case "overlay": return (bn < 0.5 ? 2 * bn * tn : 1 - 2 * (1 - bn) * (1 - tn)) * 255;
      case "difference": return Math.abs(bn - tn) * 255;
      case "darken": return Math.min(bv, tv);
      case "lighten": return Math.max(bv, tv);
      default: return tv;
    }
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let ti = i;
      if (!sameSize) {
        const tx = Math.min(top.width - 1, Math.floor((x / w) * top.width));
        const ty = Math.min(top.height - 1, Math.floor((y / h) * top.height));
        ti = (ty * top.width + tx) * 4;
      }
      const alpha = (b[ti + 3] / 255) * op;
      d[i] = clampByte(a[i] * (1 - alpha) + blendChan(a[i], b[ti]) * alpha);
      d[i + 1] = clampByte(a[i + 1] * (1 - alpha) + blendChan(a[i + 1], b[ti + 1]) * alpha);
      d[i + 2] = clampByte(a[i + 2] * (1 - alpha) + blendChan(a[i + 2], b[ti + 2]) * alpha);
      d[i + 3] = Math.max(a[i + 3], Math.round(b[ti + 3] * op));
    }
  }
  return out;
}

export function applyMaskToImage(src: ImageData, mask: SelectionMaskPayload, invert = false): ImageData {
  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  const { width: w, height: h } = src;
  for (let y = 0; y < h; y++) {
    const my = Math.min(mask.height - 1, Math.floor((y / h) * mask.height));
    for (let x = 0; x < w; x++) {
      const mx = Math.min(mask.width - 1, Math.floor((x / w) * mask.width));
      const raw = mask.data[my * mask.width + mx] ?? 255;
      const m = invert ? 255 - raw : raw;
      const p = (y * w + x) * 4;
      out.data[p + 3] = Math.round(out.data[p + 3] * (m / 255));
    }
  }
  return out;
}

export function invertMaskPayload(mask: SelectionMaskPayload): SelectionMaskPayload {
  const next = new Uint8Array(mask.data.length);
  for (let i = 0; i < mask.data.length; i++) next[i] = 255 - mask.data[i];
  return buildMaskPayload(next, mask.width, mask.height);
}

export function combineMasksPayload(
  a: SelectionMaskPayload,
  b: SelectionMaskPayload,
  op: "union" | "intersect" | "subtract" | "xor"
): SelectionMaskPayload {
  const w = a.width, h = a.height;
  const next = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const by = Math.min(b.height - 1, Math.floor((y / h) * b.height));
    for (let x = 0; x < w; x++) {
      const bx = Math.min(b.width - 1, Math.floor((x / w) * b.width));
      const av = a.data[y * w + x] ?? 0;
      const bv = b.data[by * b.width + bx] ?? 0;
      if (op === "union") next[y * w + x] = Math.max(av, bv);
      else if (op === "intersect") next[y * w + x] = Math.min(av, bv);
      else if (op === "subtract") next[y * w + x] = Math.max(0, av - bv);
      else next[y * w + x] = Math.abs(av - bv);
    }
  }
  return buildMaskPayload(next, w, h);
}

// ============================================================
// UTILITIES
// ============================================================

export function extractChannel(src: ImageData, channel: "r" | "g" | "b" | "a"): ImageData {
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  const idx = channel === "r" ? 0 : channel === "g" ? 1 : channel === "b" ? 2 : 3;
  for (let i = 0; i < s.length; i += 4) {
    const v = s[i + idx];
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
  }
  return out;
}

export function mergeChannels(rImg: ImageData, gImg?: ImageData, bImg?: ImageData): ImageData {
  const { width: w, height: h } = rImg;
  const out = new ImageData(w, h);
  const d = out.data;
  for (let i = 0; i < w * h * 4; i += 4) {
    d[i] = rImg.data[i];
    d[i + 1] = gImg ? gImg.data[Math.min(gImg.data.length - 4, i + 1)] : rImg.data[i + 1];
    d[i + 2] = bImg ? bImg.data[Math.min(bImg.data.length - 4, i + 2)] : rImg.data[i + 2];
    d[i + 3] = 255;
  }
  return out;
}

export function applyClamp(src: ImageData, minVal: number, maxVal: number): ImageData {
  const lo = Math.min(minVal, maxVal);
  const hi = Math.max(minVal, maxVal);
  const out = new ImageData(src.width, src.height);
  const s = src.data, d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = Math.max(lo, Math.min(hi, s[i]));
    d[i + 1] = Math.max(lo, Math.min(hi, s[i + 1]));
    d[i + 2] = Math.max(lo, Math.min(hi, s[i + 2]));
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function applyNormalize(src: ImageData): ImageData {
  const s = src.data;
  let minV = 255, maxV = 0;
  for (let i = 0; i < s.length; i += 4) {
    if (s[i + 3] < 16) continue;
    minV = Math.min(minV, s[i], s[i + 1], s[i + 2]);
    maxV = Math.max(maxV, s[i], s[i + 1], s[i + 2]);
  }
  const span = Math.max(1, maxV - minV);
  const out = new ImageData(src.width, src.height);
  const d = out.data;
  for (let i = 0; i < s.length; i += 4) {
    d[i] = clampByte(((s[i] - minV) / span) * 255);
    d[i + 1] = clampByte(((s[i + 1] - minV) / span) * 255);
    d[i + 2] = clampByte(((s[i + 2] - minV) / span) * 255);
    d[i + 3] = s[i + 3];
  }
  return out;
}

export function createConstantColorImage(hex: string, w = 256, h = 256): ImageData {
  const [r, g, b] = parseHexColor(hex);
  const out = new ImageData(w, h);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
  }
  return out;
}
