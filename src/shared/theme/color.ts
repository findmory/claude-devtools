export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

const HEX_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC_RE = /^(rgba?)\(([^()]*)\)$/i;
const CHANNEL_RE = /^\d{1,3}$/;
const ALPHA_RE = /^(?:\d+|\d*\.\d+)$/;

export function parseColor(input: string): Rgba | null {
  const s = input.trim();
  const hex = HEX_RE.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4)
      h = h
        .split('')
        .map((ch) => ch + ch)
        .join('');
    const n = (i: number): number => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = FUNC_RE.exec(s);
  if (fn) {
    // rgb() takes exactly 3 channels and rgba() exactly 4
    const arity = fn[1].toLowerCase() === 'rgba' ? 4 : 3;
    const parts = fn[2].split(',').map((p) => p.trim());
    if (parts.length !== arity) return null;
    const [rs, gs, bs] = parts;
    if (![rs, gs, bs].every((p) => CHANNEL_RE.test(p))) return null;
    const [r, g, b] = [rs, gs, bs].map(Number);
    if (r > 255 || g > 255 || b > 255) return null;
    if (parts.length === 3) return { r, g, b, a: 1 };
    if (!ALPHA_RE.test(parts[3])) return null;
    const a = Number(parts[3]);
    if (a > 1) return null;
    return { r, g, b, a };
  }
  return null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const hex2 = (v: number): string => Math.round(v).toString(16).padStart(2, '0');

export function formatColor(c: Rgba): string {
  if (c.a >= 1) return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  const a = Number(c.a.toFixed(3));
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
}

/** Lowercase `#rrggbb`, or `#rrggbbaa` when translucent */
export function toHex(c: Rgba): string {
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a >= 1 ? base : `${base}${hex2(c.a * 255)}`;
}

export function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const ch = (x: number, y: number): number => clamp(Math.round(x + (y - x) * t), 0, 255);
  return {
    r: ch(a.r, b.r),
    g: ch(a.g, b.g),
    b: ch(a.b, b.b),
    a: clamp(a.a + (b.a - a.a) * t, 0, 1),
  };
}

export function withAlpha(c: Rgba, alpha: number): Rgba {
  return { ...c, a: clamp(alpha, 0, 1) };
}

export function relativeLuminance(c: Rgba): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function isDarkColor(c: Rgba): boolean {
  return contrastRatio(c, WHITE) > contrastRatio(c, BLACK);
}

export function readableOn(c: Rgba): Rgba {
  return isDarkColor(c) ? WHITE : BLACK;
}
