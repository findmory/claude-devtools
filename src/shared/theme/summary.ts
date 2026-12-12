import { toHex } from './color';
import { resolvePalette } from './palette';

import type { ThemeFile, ThemeListEntry } from './types';

const SWATCH_SLOTS = [
  'background',
  'foreground',
  'purple',
  'blue',
  'green',
  'yellow',
  'red',
  'pink',
] as const;

/** Lowercase hex (`#rrggbb`, or `#rrggbbaa` when translucent), so swatches and color inputs never see rgba() */
export function themeSwatches(theme: ThemeFile): string[] {
  const palette = resolvePalette(theme.palette);
  return SWATCH_SLOTS.map((slot) => toHex(palette[slot]));
}

export function summarizeTheme(
  theme: ThemeFile,
  builtIn: boolean,
  errors: readonly string[] = []
): ThemeListEntry {
  return {
    id: theme.id,
    name: theme.name,
    builtIn,
    swatches: themeSwatches(theme),
    ...(errors.length > 0 ? { errors: [...errors] } : {}),
  };
}
