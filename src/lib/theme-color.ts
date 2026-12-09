// Pure colour helpers: used on the server (the shop colour is in the first HTML, no green flash) and in the browser.

export const DEFAULT_THEME_COLOR = "#7fa53a";
/** the classic near-black used for the sidebar, dark buttons and text */
export const DEFAULT_DARK_COLOR = "#141414";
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

/** A picked colour as stored: lower-case #rrggbb, or the default when it isn't a colour. Picks are used exactly as chosen. */
export function readableThemeColor(hex?: string | null): string {
  return isHexColor(hex) ? hex.trim().toLowerCase() : DEFAULT_THEME_COLOR;
}
export function readableDarkColor(hex?: string | null): string {
  return isHexColor(hex) ? hex.trim().toLowerCase() : DEFAULT_DARK_COLOR;
}

/** WCAG relative luminance of a colour. */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Text colour on a surface of this colour: white when white reads well on it, otherwise
 * (light colours such as a bright yellow) a deep shade of the same colour.
 */
export function textOn(hex: string): string {
  if (1.05 / (luminance(hex) + 0.05) >= 2.5) return "#ffffff";
  const [h, s] = rgbToHsl(...hexToRgb(hex));
  return hslHex(h, Math.min(0.7, s), 0.13);
}

/**
 * Five grades of one colour, dark → light — the colour itself is one of them,
 * the others are darker and lighter versions of the very same colour.
 */
export function colourGrades(baseHex: string): string[] {
  const hex = isHexColor(baseHex) ? baseHex.trim().toLowerCase() : DEFAULT_THEME_COLOR;
  const [h, s, l] = rgbToHsl(...hexToRgb(hex));
  const sat = s < 0.08 ? s : Math.max(0.3, s); // a grey stays grey
  const steps = [0.16, 0.28, 0.4, 0.52, 0.66];
  let own = 0;
  steps.forEach((t, i) => {
    if (Math.abs(t - l) < Math.abs(steps[own] - l)) own = i;
  });
  return steps.map((t, i) => (i === own ? hex : hslHex(h, sat, t)));
}
export const themeShades = colourGrades;
export const darkShades = colourGrades;

/** The shop's main colour right now (for canvas drawings that can't use CSS variables). */
export function currentBrandColor(name = "--color-leaf-500", fallback = DEFAULT_THEME_COLOR): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return isHexColor(v) ? v : fallback;
}

/** `:root { … }` with the shop's colours, for a <style> tag in the server-rendered page. */
export function themeCss(baseHex?: string | null, darkHex?: string | null): string {
  return `:root{${Object.entries(shopPalette(baseHex, darkHex))
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}}`;
}

/** Builds Tailwind v4 `--color-leaf-*` & `--color-backdrop` CSS variables from a base hex color. */
export function themePalette(baseHex?: string | null): Record<string, string> {
  const hex = readableThemeColor(baseHex);
  if (hex === DEFAULT_THEME_COLOR) {
    // the original green theme, exactly as in globals.css
    return {
      "--color-leaf-50": "#f4f9ee",
      "--color-leaf-100": "#e6f1d8",
      "--color-leaf-200": "#d3e8bb",
      "--color-leaf-300": "#bddb9a",
      "--color-leaf-250": "#b6e07a",
      "--color-leaf-400": "#9fd35a",
      "--color-leaf-450": "#8db446",
      "--color-leaf-500": "#7fa53a",
      "--color-leaf-600": "#6a8d2d",
      "--color-hero-top": "#eaf4dc",
      "--color-hero-bottom": "#cfe5b4",
      "--color-chef-bg": "#e9f2dc",
      "--color-chef-line": "#d5e4c2",
      "--color-chef-tool": "#b5cb98",
      "--color-backdrop": "#eef1ea",
      "--color-sofa": "#6d7a58",
      "--color-on-leaf": "#ffffff",
    };
  }
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const sat = s < 0.08 ? s : Math.max(0.25, s); // a grey or black pick stays neutral (no stray tint)
  return {
    "--color-leaf-50": hslHex(h, Math.min(0.55, sat * 0.65), 0.96),
    "--color-leaf-100": hslHex(h, Math.min(0.6, sat * 0.75), 0.9),
    "--color-leaf-200": hslHex(h, Math.min(0.65, sat * 0.8), 0.82),
    "--color-leaf-300": hslHex(h, Math.min(0.7, sat * 0.85), 0.72),
    // bright versions for the dark sidebar and dark bars on QR cards
    "--color-leaf-250": hslHex(h, Math.min(0.65, sat), 0.68),
    "--color-leaf-400": hslHex(h, Math.min(0.7, sat + 0.1), Math.min(0.66, Math.max(0.56, l + 0.2))),
    "--color-leaf-450": hslHex(h, sat, Math.min(0.6, l + 0.06)),
    "--color-leaf-500": hex,
    "--color-leaf-600": hslHex(h, sat, Math.max(0.16, l - 0.07)),
    "--color-hero-top": hslHex(h, Math.min(0.5, sat * 0.6), 0.91),
    "--color-hero-bottom": hslHex(h, Math.min(0.48, sat * 0.6), 0.8),
    "--color-chef-bg": hslHex(h, Math.min(0.42, sat * 0.5), 0.91),
    "--color-chef-line": hslHex(h, Math.min(0.32, sat * 0.4), 0.83),
    "--color-chef-tool": hslHex(h, Math.min(0.3, sat * 0.4), 0.69),
    "--color-backdrop": hslHex(h, Math.min(0.18, sat * 0.25), 0.94),
    // the 3D sofas: a soft, fabric-like version of the colour
    "--color-sofa": hslHex(h, Math.min(0.32, sat * 0.55), 0.42),
    "--color-on-leaf": textOn(hex),
    "--color-on-leaf-force": textOn(hex),
  };
}

/**
 * The shop's second colour, used where the app was black: `--color-ink` for the sidebar and dark
 * buttons (exactly the picked colour), `--color-ink-text` for text and borders (a deep shade of it,
 * so text always reads), and the text colour that goes on top of it.
 */
export function darkPalette(darkHex?: string | null): Record<string, string> {
  const hex = readableDarkColor(darkHex);
  if (hex === DEFAULT_DARK_COLOR) {
    return {
      "--color-ink": "#141414",
      "--color-ink-soft": "#2a2a2a",
      "--color-ink-top": "#262626",
      "--color-ink-text": "#141414",
      "--color-scrim": "#141414",
      "--color-on-ink": "#ffffff",
    };
  }
  const [h, s, l] = rgbToHsl(...hexToRgb(hex));
  const on = textOn(hex);
  const light = on !== "#ffffff";
  return {
    "--color-ink": hex,
    "--color-ink-soft": hslHex(h, s, light ? Math.max(0, l - 0.06) : Math.min(0.45, l + 0.08)),
    "--color-ink-top": hslHex(h, s, light ? Math.min(0.95, l + 0.06) : Math.min(0.45, l + 0.07)),
    "--color-ink-text": hslHex(h, Math.min(0.6, s), Math.min(l, 0.15)),
    "--color-scrim": hslHex(h, Math.min(0.5, s), 0.1),
    "--color-on-ink": on,
    "--color-on-ink-force": on,
  };
}

/** Both shop colours together. On a light dark-colour surface the bright accents (made for dark
 *  backgrounds) switch to the deeper main shade so they still stand out. */
export function shopPalette(main?: string | null, dark?: string | null): Record<string, string> {
  const vars: Record<string, string> = { ...themePalette(main), ...darkPalette(dark) };
  if (vars["--color-on-ink"] !== "#ffffff") {
    vars["--color-leaf-250"] = vars["--color-leaf-600"];
    vars["--color-leaf-400"] = vars["--color-leaf-600"];
  }
  return vars;
}

/** Applies the restaurant's theme color (or resets to default green) on `document.documentElement`. */
export function applyThemeColor(hex?: string | null, darkHex?: string | null) {
  if (typeof document === "undefined") return;
  const vars = shopPalette(hex, darkHex);
  // a shop going back to the defaults drops the "force" values (so nothing differs from the default look)
  if (!("--color-on-ink-force" in vars)) document.documentElement.style.removeProperty("--color-on-ink-force");
  if (!("--color-on-leaf-force" in vars)) document.documentElement.style.removeProperty("--color-on-leaf-force");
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

        // a real logo colour covers a fair part of the logo; thin blends where two colours meet don't
        const total = [...buckets.values()].reduce((n, x) => n + x.weight, 0);
        const sorted = [...buckets.values()].filter((x) => x.weight >= total * 0.06).sort((a, b) => b.weight - a.weight);
        const picked: { rgb: [number, number, number]; hex: string }[] = [];

        for (const item of sorted) {
          const r = item.r / item.weight;
          const g = item.g / item.weight;
          const b = item.b / item.weight;
          const [h, s, l] = rgbToHsl(r, g, b);
          // Clamp lightness so white text on buttons remains legible
          // the logo's own colour, as it is
          const [cr, cg, cb] = hslToRgb(h, s, l);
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
