// src/shared/theme/resolve.ts
import { isDarkColor, parseColor } from './color';
import { CSS_VARS } from './cssVarMap';
import { resolvePalette } from './palette';
import { deriveRoles, isRoleKey, type RoleKey } from './roles';

import type { ResolvedTheme, ThemeFile } from './types';

const PIN_NAME_RE = /^--[a-zA-Z0-9-]{1,64}$/;
const PIN_VALUE_MAX = 200;
const PIN_VALUE_FORBIDDEN_RE = /[{};<>\\@]|\/\*/;
const PIN_RESOURCE_FN_RE = /(?:url|image|image-set|cross-fade|element|src)\s*\(/i;

/** True when the value holds an ASCII control character (U+0000-U+001F or U+007F). */
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * True when every quote closes and every paren closes in order.
 * Parens inside a quoted string are ignored.
 */
function isBalanced(value: string): boolean {
  let quote: string | null = null;
  let depth = 0;
  for (const ch of value) {
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return quote === null && depth === 0;
}

/**
 * Guard for pinned CSS variables, which are interpolated verbatim into a <style> element.
 * Name: `--` plus 1-64 letters, digits or hyphens.
 * Value: non-empty after trim, at most 200 characters, none of `{ } ; < > \ @` or `/*`,
 * and balanced quotes and parens.
 * Also rejected: ASCII control characters, and the resource-loading functions `url(`,
 * `image(`, `image-set(` (and `-webkit-image-set(`), `cross-fade(`, `element(` and `src(`.
 * The app has no CSP, so a shared theme could otherwise load a remote URL as a tracking beacon.
 */
export function isSafePin(name: string, value: string): boolean {
  return (
    PIN_NAME_RE.test(name) &&
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= PIN_VALUE_MAX &&
    !PIN_VALUE_FORBIDDEN_RE.test(value) &&
    !hasControlChar(value) &&
    !PIN_RESOURCE_FN_RE.test(value) &&
    isBalanced(value)
  );
}

export function resolveTheme(theme: ThemeFile): ResolvedTheme {
  const palette = resolvePalette(theme.palette);
  const explicit: Partial<Record<RoleKey, string>> = {};
  const pins: Record<string, string> = {};
  const warnings: string[] = [];
  for (const [key, value] of Object.entries(theme.roles ?? {})) {
    if (key.startsWith('--')) {
      if (isSafePin(key, value)) pins[key] = value;
      else warnings.push(`Ignored pinned variable "${key}": invalid name or value`);
    } else if (isRoleKey(key)) explicit[key] = value;
  }
  const roles = deriveRoles(palette, explicit);
  const vars: Record<string, string> = {};
  for (const [name, fn] of Object.entries(CSS_VARS)) vars[name] = fn(roles, palette);
  Object.assign(vars, pins);
  const surface = parseColor(vars['--color-surface']);
  return {
    id: theme.id,
    name: theme.name,
    vars,
    isDarkBackground: isDarkColor(surface ?? roles['surface.base']),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/** Code-unit order, identical to the default sort and stable across locales. */
function compareCodeUnits(x: string, y: string): number {
  if (x < y) return -1;
  return x > y ? 1 : 0;
}

export function buildThemeCss(resolved: ResolvedTheme): string {
  const lines = Object.keys(resolved.vars)
    .sort(compareCodeUnits)
    .map((name) => `  ${name}: ${resolved.vars[name]};`);
  return `:root:root {\n${lines.join('\n')}\n}\n`;
}
