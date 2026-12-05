/** Color utilities for deriving accessible accent variants. Pure, no DOM. */

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isHex(v: unknown): v is string {
  return typeof v === "string" && HEX_RE.test(v);
}

export function normalizeHex(v: string): string | null {
  let s = v.trim();
  if (!s.startsWith("#")) s = "#" + s;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) s = "#" + [...s.slice(1)].map((c) => c + c).join("");
  return HEX_RE.test(s) ? s.toUpperCase() : null;
}

type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1–21. */
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export function mix(a: string, b: string, t: number): string {
  const ra = hexToRgb(a), rb = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => ra[i]! + (rb[i]! - ra[i]!) * t) as RGB);
}

/**
 * Move a color toward white (on dark backgrounds) or black (on light
 * backgrounds) in small steps until it reaches the target contrast. Keeps the
 * hue recognizable while guaranteeing legibility.
 */
export function ensureContrast(hex: string, background: string, target = 4.5): string {
  if (contrast(hex, background) >= target) return hex.toUpperCase();
  const towards = luminance(background) < 0.5 ? "#FFFFFF" : "#000000";
  for (let t = 0.04; t <= 1.0001; t += 0.04) {
    const c = mix(hex, towards, t);
    if (contrast(c, background) >= target) return c;
  }
  return towards;
}

/** Readable text color to place on top of a filled accent. */
export function onColor(hex: string): string {
  return contrast(hex, "#0A0A0A") >= contrast(hex, "#FFFFFF") ? "#0A0A0A" : "#FFFFFF";
}
