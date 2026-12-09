"use client";

export const DEFAULT_THEME_COLOR = "#7fa53a";
export const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX_COLOR_RE.test(v.trim());
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = l * 255;
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

function hslHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)));
  return rgbToHex(r, g, b);
}

/** Builds Tailwind v4 `--color-leaf-*` & `--color-backdrop` CSS variables from a base hex color. */
export function themePalette(baseHex?: string | null): Record<string, string> {
  const hex = isHexColor(baseHex) ? baseHex.trim() : DEFAULT_THEME_COLOR;
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const sat = Math.max(0.25, s);
  const midL = Math.min(0.52, Math.max(0.32, l));
  return {
    "--color-leaf-50": hslHex(h, Math.min(0.55, sat * 0.65), 0.96),
    "--color-leaf-100": hslHex(h, Math.min(0.6, sat * 0.75), 0.9),
    "--color-leaf-200": hslHex(h, Math.min(0.65, sat * 0.8), 0.82),
    "--color-leaf-300": hslHex(h, Math.min(0.7, sat * 0.85), 0.72),
    "--color-leaf-500": hex,
    "--color-leaf-600": hslHex(h, sat, Math.max(0.24, midL - 0.08)),
    "--color-backdrop": hslHex(h, Math.min(0.18, sat * 0.25), 0.94),
  };
}

/** Applies the restaurant's theme color (or resets to default green) on `document.documentElement`. */
export function applyThemeColor(hex?: string | null) {
  if (typeof document === "undefined") return;
  const vars = themePalette(hex);
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) {
    root.setProperty(k, v);
  }
}

/**
 * Extracts up to 4 dominant, readable brand colors from an uploaded logo (`data:` URL or image URL)
 * using an offscreen 48x48 canvas. Ignores transparent, near-white, near-black, and grey pixels.
 */
export function extractLogoColors(src: string, maxColors = 4): Promise<string[]> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || !src) {
      resolve([]);
      return;
    }
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve([]);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [, s, l] = rgbToHsl(r, g, b);
          if (l > 0.88 || l < 0.12 || s < 0.18) continue;

          // Quantize into 24-step RGB buckets so similar shades cluster together
          const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
          const prev = buckets.get(key) ?? { r: 0, g: 0, b: 0, weight: 0 };
          const w = 1 + s * 1.5;
          prev.r += r * w;
          prev.g += g * w;
          prev.b += b * w;
          prev.weight += w;
          buckets.set(key, prev);
        }

        const sorted = [...buckets.values()].sort((a, b) => b.weight - a.weight);
        const picked: { rgb: [number, number, number]; hex: string }[] = [];

        for (const item of sorted) {
          const r = item.r / item.weight;
          const g = item.g / item.weight;
          const b = item.b / item.weight;
          const [h, s, l] = rgbToHsl(r, g, b);
          // Clamp lightness so white text on buttons remains legible
          const clampedL = Math.min(0.52, Math.max(0.32, l));
          const [cr, cg, cb] = hslToRgb(h, Math.max(0.35, s), clampedL);
          const hex = rgbToHex(cr, cg, cb);

          const tooClose = picked.some((p) => {
            const dr = p.rgb[0] - cr;
            const dg = p.rgb[1] - cg;
            const db = p.rgb[2] - cb;
            return Math.sqrt(dr * dr + dg * dg + db * db) < 48;
          });
          if (!tooClose) {
            picked.push({ rgb: [cr, cg, cb], hex });
            if (picked.length >= maxColors) break;
          }
        }

        resolve(picked.map((p) => p.hex));
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
}
