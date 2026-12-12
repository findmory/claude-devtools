/**
 * Global fonts. Stored in config (appearance.typography), not in themes, so they
 * survive theme switches. Emitted as --font-ui and --font-code next to the theme CSS.
 */

import { isSafeCssValue } from './cssValue';

export interface Typography {
  /** CSS font-family list for the interface. null = built-in stack. */
  uiFont: string | null;
  /** CSS font-family list for code. null = built-in stack. */
  codeFont: string | null;
}

export const DEFAULT_TYPOGRAPHY: Typography = { uiFont: null, codeFont: null };

export const FONT_VALUE_MAX = 200;

/** The body stack index.css used before typography settings */
export const DEFAULT_UI_FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif";

/** Tailwind's default mono stack, which font-mono used before typography settings */
export const DEFAULT_CODE_FONT_STACK =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";

export const UI_FONT_SUGGESTIONS: readonly string[] = [
  'system-ui',
  'Inter',
  'SF Pro Text',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'IBM Plex Sans',
];

export const CODE_FONT_SUGGESTIONS: readonly string[] = [
  'JetBrains Mono',
  'Fira Code',
  'SF Mono',
  'Menlo',
  'Cascadia Code',
  'Consolas',
  'IBM Plex Mono',
];

export function isSafeFontFamily(value: unknown): value is string {
  return typeof value === 'string' && isSafeCssValue(value, FONT_VALUE_MAX);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Typography from untrusted input (config file, store). Unsafe or missing values become null. */
export function sanitizeTypography(raw: unknown): Typography {
  if (!isPlainObject(raw)) return { ...DEFAULT_TYPOGRAPHY };
  return {
    uiFont: isSafeFontFamily(raw.uiFont) ? raw.uiFont.trim() : null,
    codeFont: isSafeFontFamily(raw.codeFont) ? raw.codeFont.trim() : null,
  };
}

/** The user's font first, the built-in stack after it as a fallback */
export function fontStack(font: string | null, fallback: string): string {
  return font ? `${font}, ${fallback}` : fallback;
}

export function buildTypographyCss(typography: Typography): string {
  const safe = sanitizeTypography(typography);
  return (
    ':root:root {\n' +
    `  --font-code: ${fontStack(safe.codeFont, DEFAULT_CODE_FONT_STACK)};\n` +
    `  --font-ui: ${fontStack(safe.uiFont, DEFAULT_UI_FONT_STACK)};\n` +
    '}\n'
  );
}
