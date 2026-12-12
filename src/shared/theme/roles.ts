import { isDarkColor, mix, parseColor, type Rgba, WHITE, withAlpha } from './color';
import { isPaletteSlot, type Palette } from './palette';

export const ROLE_KEYS = [
  'surface.base',
  'surface.raised',
  'surface.overlay',
  'surface.sidebar',
  'surface.hover',
  'text.primary',
  'text.secondary',
  'text.muted',
  'border.subtle',
  'border.default',
  'border.emphasis',
  'accent',
  'link',
  'error',
  'warning',
  'success',
  'info',
  'highlight',
  'selection',
  'search.highlight',
  'search.highlightActive',
  'code.bg',
  'card.bg',
  'user.bg',
  'user.text',
  'user.border',
  'composer.accent',
  'syntax.keyword',
  'syntax.string',
  'syntax.number',
  'syntax.function',
  'syntax.type',
  'syntax.comment',
  'syntax.variable',
  'syntax.operator',
  'syntax.punctuation',
  'diff.added',
  'diff.removed',
  'diff.addedBg',
  'diff.removedBg',
  'ansi.black',
  'ansi.red',
  'ansi.green',
  'ansi.yellow',
  'ansi.blue',
  'ansi.magenta',
  'ansi.cyan',
  'ansi.white',
  'ansi.brightBlack',
  'ansi.brightRed',
  'ansi.brightGreen',
  'ansi.brightYellow',
  'ansi.brightBlue',
  'ansi.brightMagenta',
  'ansi.brightCyan',
  'ansi.brightWhite',
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];
export type Roles = Record<RoleKey, Rgba>;

export function isRoleKey(key: string): key is RoleKey {
  return (ROLE_KEYS as readonly string[]).includes(key);
}

interface Ctx {
  p: Palette;
  r: (k: RoleKey) => Rgba;
}

const bright = (c: Rgba): Rgba => mix(c, WHITE, 0.15);
const darker = (p: Palette): Rgba => (isDarkColor(p.background) ? p.background : p.foreground);
const lighter = (p: Palette): Rgba => (isDarkColor(p.background) ? p.foreground : p.background);

const DEFAULTS = new Map<RoleKey, (c: Ctx) => Rgba>([
  ['surface.base', ({ p }) => p.background],
  ['surface.raised', ({ r }) => mix(r('surface.base'), r('text.primary'), 0.08)],
  ['surface.overlay', ({ r }) => r('surface.raised')],
  ['surface.sidebar', ({ r }) => mix(r('surface.base'), r('text.primary'), -0.02)],
  ['surface.hover', ({ p }) => p.currentLine],
  ['text.primary', ({ p }) => p.foreground],
  ['text.secondary', ({ r }) => mix(r('text.primary'), r('surface.base'), 0.35)],
  ['text.muted', ({ r }) => mix(r('text.primary'), r('surface.base'), 0.55)],
  ['border.subtle', ({ r }) => withAlpha(r('text.primary'), 0.05)],
  ['border.default', ({ r }) => withAlpha(r('text.primary'), 0.05)],
  ['border.emphasis', ({ r }) => withAlpha(r('text.primary'), 0.1)],
  ['accent', ({ p }) => p.purple],
  ['link', ({ p }) => p.blue],
  ['error', ({ p }) => p.red],
  ['warning', ({ p }) => p.orange],
  ['success', ({ p }) => p.green],
  ['info', ({ p }) => p.blue],
  ['highlight', ({ p }) => p.yellow],
  ['selection', ({ p }) => p.selection],
  ['search.highlight', ({ r }) => withAlpha(mix(r('highlight'), r('surface.base'), 0.5), 0.5)],
  ['search.highlightActive', ({ r }) => withAlpha(r('highlight'), 0.7)],
  ['code.bg', ({ r }) => mix(r('surface.base'), r('text.primary'), 0.03)],
  ['card.bg', ({ r }) => mix(r('surface.base'), r('text.primary'), -0.01)],
  ['user.bg', ({ r }) => r('surface.raised')],
  ['user.text', ({ r }) => r('text.secondary')],
  ['user.border', ({ r }) => withAlpha(r('text.primary'), 0.08)],
  ['composer.accent', ({ r }) => r('accent')],
  ['syntax.keyword', ({ p }) => p.pink],
  ['syntax.string', ({ p }) => p.yellow],
  ['syntax.number', ({ p }) => p.orange],
  ['syntax.function', ({ p }) => p.green],
  ['syntax.type', ({ p }) => p.cyan],
  ['syntax.comment', ({ p }) => p.comment],
  ['syntax.variable', ({ r }) => r('text.primary')],
  ['syntax.operator', ({ p }) => p.pink],
  ['syntax.punctuation', ({ r }) => r('text.primary')],
  ['diff.added', ({ p }) => p.green],
  ['diff.removed', ({ p }) => p.red],
  ['diff.addedBg', ({ r }) => withAlpha(r('diff.added'), 0.15)],
  ['diff.removedBg', ({ r }) => withAlpha(r('diff.removed'), 0.15)],
  ['ansi.black', ({ p }) => mix(darker(p), lighter(p), 0.1)],
  ['ansi.red', ({ p }) => p.red],
  ['ansi.green', ({ p }) => p.green],
  ['ansi.yellow', ({ p }) => p.yellow],
  ['ansi.blue', ({ p }) => p.blue],
  ['ansi.magenta', ({ p }) => p.purple],
  ['ansi.cyan', ({ p }) => p.cyan],
  ['ansi.white', ({ p }) => mix(lighter(p), darker(p), 0.15)],
  ['ansi.brightBlack', ({ p }) => mix(darker(p), lighter(p), 0.4)],
  ['ansi.brightRed', ({ r }) => bright(r('ansi.red'))],
  ['ansi.brightGreen', ({ r }) => bright(r('ansi.green'))],
  ['ansi.brightYellow', ({ r }) => bright(r('ansi.yellow'))],
  ['ansi.brightBlue', ({ r }) => bright(r('ansi.blue'))],
  ['ansi.brightMagenta', ({ r }) => bright(r('ansi.magenta'))],
  ['ansi.brightCyan', ({ r }) => bright(r('ansi.cyan'))],
  ['ansi.brightWhite', ({ p }) => lighter(p)],
]);

export function deriveRoles(palette: Palette, explicit: Partial<Record<RoleKey, string>>): Roles {
  const cache = new Map<RoleKey, Rgba>();
  const resolving = new Set<RoleKey>();

  const fromDefault = (k: RoleKey): Rgba => DEFAULTS.get(k)!({ p: palette, r: get });

  function fromExplicit(value: string): Rgba | null {
    if (isPaletteSlot(value)) return palette[value];
    if (isRoleKey(value)) {
      if (resolving.has(value)) return null;
      return get(value);
    }
    return parseColor(value);
  }

  function get(k: RoleKey): Rgba {
    const cached = cache.get(k);
    if (cached) return cached;
    resolving.add(k);
    const value = explicit[k];
    const result = (value !== undefined ? fromExplicit(value) : null) ?? fromDefault(k);
    resolving.delete(k);
    cache.set(k, result);
    return result;
  }

  return Object.fromEntries(ROLE_KEYS.map((k) => [k, get(k)])) as Roles;
}
