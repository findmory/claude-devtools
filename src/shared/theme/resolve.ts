// src/shared/theme/resolve.ts
import { isDarkColor } from './color';
import { CSS_VARS } from './cssVarMap';
import { resolvePalette } from './palette';
import { deriveRoles, isRoleKey, type RoleKey } from './roles';

import type { ResolvedTheme, ThemeFile } from './types';

export function resolveTheme(theme: ThemeFile): ResolvedTheme {
  const palette = resolvePalette(theme.palette);
  const explicit: Partial<Record<RoleKey, string>> = {};
  const pins: Record<string, string> = {};
  for (const [key, value] of Object.entries(theme.roles ?? {})) {
    if (key.startsWith('--')) pins[key] = value;
    else if (isRoleKey(key)) explicit[key] = value;
  }
  const roles = deriveRoles(palette, explicit);
  const vars: Record<string, string> = {};
  for (const [name, fn] of Object.entries(CSS_VARS)) vars[name] = fn(roles, palette);
  Object.assign(vars, pins);
  return {
    id: theme.id,
    name: theme.name,
    vars,
    isDarkBackground: isDarkColor(roles['surface.base']),
  };
}

export function buildThemeCss(resolved: ResolvedTheme): string {
  const lines = Object.keys(resolved.vars)
    .sort((x, y) => x.localeCompare(y))
    .map((name) => `  ${name}: ${resolved.vars[name]};`);
  return `:root:root {\n${lines.join('\n')}\n}\n`;
}
