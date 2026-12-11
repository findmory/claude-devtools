import { resolveTheme } from '../resolve';

import defaultDark from './default-dark.json';
import defaultLight from './default-light.json';

import type { ResolvedTheme, ThemeFile } from '../types';

export const DEFAULT_THEME_ID = 'default-dark';

export const BUILTIN_THEMES: readonly ThemeFile[] = [
  defaultDark as unknown as ThemeFile,
  defaultLight as unknown as ThemeFile,
];

export function getBuiltinTheme(id: string): ThemeFile | undefined {
  return BUILTIN_THEMES.find((t) => t.id === id);
}

export function resolveThemeById(id: string): ResolvedTheme {
  return resolveTheme(getBuiltinTheme(id) ?? getBuiltinTheme(DEFAULT_THEME_ID)!);
}
