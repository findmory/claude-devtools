import { resolveTheme } from '../resolve';

import dark2026 from './dark-2026.json';
import defaultDark from './default-dark.json';
import defaultLight from './default-light.json';
import draculaClassic from './dracula-classic.json';
import light2026 from './light-2026.json';

import type { ResolvedTheme, ThemeFile } from '../types';

export const DEFAULT_THEME_ID = 'default-dark';

export const BUILTIN_THEMES: readonly ThemeFile[] = [
  defaultDark as unknown as ThemeFile,
  defaultLight as unknown as ThemeFile,
  dark2026 as unknown as ThemeFile,
  light2026 as unknown as ThemeFile,
  draculaClassic as unknown as ThemeFile,
];

export const BUILTIN_THEME_IDS: readonly string[] = BUILTIN_THEMES.map((t) => t.id);

export function isBuiltinThemeId(id: string): boolean {
  return BUILTIN_THEME_IDS.includes(id);
}

export function getBuiltinTheme(id: string): ThemeFile | undefined {
  return BUILTIN_THEMES.find((t) => t.id === id);
}

/** Custom themes first, then built-ins, then Default Dark */
export function findTheme(id: string, custom: readonly ThemeFile[] = []): ThemeFile {
  return (
    custom.find((t) => t.id === id) ?? getBuiltinTheme(id) ?? getBuiltinTheme(DEFAULT_THEME_ID)!
  );
}

export function resolveThemeById(id: string, custom: readonly ThemeFile[] = []): ResolvedTheme {
  return resolveTheme(findTheme(id, custom));
}
