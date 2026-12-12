/**
 * Pure helpers for the Appearance editor. Every edit returns a new ThemeFile.
 */

import { parseColor, toHex } from './color';
import { resolvePalette } from './palette';
import { deriveRoles, isRoleKey, ROLE_KEYS, type RoleKey } from './roles';
import { isHexColor } from './schema';
import { PALETTE_SLOTS, type PaletteSlot, type ThemeFile } from './types';

const NAME_MAX = 100;

export const REQUIRED_PALETTE_SLOTS: readonly PaletteSlot[] = ['background', 'foreground'];

const isRequired = (slot: PaletteSlot): boolean => REQUIRED_PALETTE_SLOTS.includes(slot);

const ansi = ROLE_KEYS.filter((k) => k.startsWith('ansi.'));

export const ROLE_GROUPS: readonly { id: string; label: string; keys: readonly RoleKey[] }[] = [
  {
    id: 'surfaces',
    label: 'Surfaces',
    keys: ['surface.base', 'surface.raised', 'surface.overlay', 'surface.sidebar', 'surface.hover'],
  },
  { id: 'text', label: 'Text', keys: ['text.primary', 'text.secondary', 'text.muted'] },
  { id: 'borders', label: 'Borders', keys: ['border.subtle', 'border.default', 'border.emphasis'] },
  {
    id: 'status',
    label: 'Accent and status',
    keys: ['accent', 'link', 'error', 'warning', 'success', 'info'],
  },
  {
    id: 'content',
    label: 'Content and messages',
    keys: ['code.bg', 'card.bg', 'user.bg', 'user.text', 'user.border', 'composer.accent'],
  },
  {
    id: 'highlight',
    label: 'Selection and highlight',
    keys: ['highlight', 'selection', 'search.highlight', 'search.highlightActive'],
  },
  { id: 'syntax', label: 'Syntax', keys: ROLE_KEYS.filter((k) => k.startsWith('syntax.')) },
  { id: 'diff', label: 'Diff', keys: ROLE_KEYS.filter((k) => k.startsWith('diff.')) },
  { id: 'ansi', label: 'Terminal colors', keys: ansi },
];

const HEX_BODY_RE = /^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** `#rgb`, `#rrggbb` or `#rrggbbaa`, with or without `#`, as lowercase with `#`. Else null. */
export function normalizeHexInput(text: string): string | null {
  const body = text.trim().replace(/^#/, '');
  return HEX_BODY_RE.test(body) ? `#${body.toLowerCase()}` : null;
}

/** `#rrggbb` for `<input type="color">`, which can't show alpha */
export function pickerHex(color: string): string {
  const parsed = parseColor(color);
  return parsed ? toHex({ ...parsed, a: 1 }) : '#000000';
}

/** The picked color, keeping the alpha the previous value had */
export function withPickerValue(picked: string, previous: string | null): string {
  const prev = previous ? normalizeHexInput(previous) : null;
  return prev?.length === 9
    ? `${picked.toLowerCase()}${prev.slice(7)}`
    : picked.toLowerCase();
}

export interface PaletteFieldModel {
  slot: PaletteSlot;
  /** The value in the file, or null when the slot uses its fallback */
  value: string | null;
  /** The color in use, as lowercase hex */
  effective: string;
  required: boolean;
}

export function paletteFields(theme: ThemeFile): PaletteFieldModel[] {
  const resolved = resolvePalette(theme.palette);
  return PALETTE_SLOTS.map((slot) => ({
    slot,
    value: theme.palette[slot] ?? null,
    effective: toHex(resolved[slot]),
    required: isRequired(slot),
  }));
}

function explicitRoles(theme: ThemeFile): Partial<Record<RoleKey, string>> {
  const explicit: Partial<Record<RoleKey, string>> = {};
  for (const [key, value] of Object.entries(theme.roles ?? {})) {
    if (isRoleKey(key)) explicit[key] = value;
  }
  return explicit;
}

export interface RoleFieldModel {
  key: RoleKey;
  /** The value in the file (hex, palette slot or role key), or null when derived */
  value: string | null;
  effective: string;
}

export function roleFields(theme: ThemeFile): Map<RoleKey, RoleFieldModel> {
  const explicit = explicitRoles(theme);
  const roles = deriveRoles(resolvePalette(theme.palette), explicit);
  return new Map(
    ROLE_KEYS.map((key) => [
      key,
      { key, value: explicit[key] ?? null, effective: toHex(roles[key]) },
    ])
  );
}

export interface PinnedVariable {
  name: string;
  value: string;
}

export function pinnedVariables(theme: ThemeFile): PinnedVariable[] {
  return Object.entries(theme.roles ?? {})
    .filter(([key]) => key.startsWith('--'))
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

function withRoles(theme: ThemeFile, roles: Record<string, string>): ThemeFile {
  const rest = Object.fromEntries(Object.entries(theme).filter(([k]) => k !== 'roles'));
  return (Object.keys(roles).length > 0 ? { ...rest, roles } : rest) as unknown as ThemeFile;
}

export function setPaletteSlot(
  theme: ThemeFile,
  slot: PaletteSlot,
  value: string | null
): ThemeFile {
  if (value === null) {
    if (isRequired(slot)) return theme;
    const palette = Object.fromEntries(Object.entries(theme.palette).filter(([k]) => k !== slot));
    return { ...theme, palette: palette as ThemeFile['palette'] };
  }
  if (!isHexColor(value)) return theme;
  return { ...theme, palette: { ...theme.palette, [slot]: value } };
}

export function setRole(theme: ThemeFile, key: RoleKey, value: string | null): ThemeFile {
  const roles = Object.fromEntries(Object.entries(theme.roles ?? {}).filter(([k]) => k !== key));
  if (value !== null) roles[key] = value;
  return withRoles(theme, roles);
}

export function unpinVariable(theme: ThemeFile, name: string): ThemeFile {
  const roles = Object.fromEntries(Object.entries(theme.roles ?? {}).filter(([k]) => k !== name));
  return withRoles(theme, roles);
}

export function unpinAll(theme: ThemeFile): ThemeFile {
  const roles = Object.fromEntries(
    Object.entries(theme.roles ?? {}).filter(([key]) => !key.startsWith('--'))
  );
  return withRoles(theme, roles);
}

export function lockedColorsMessage(count: number): string {
  return count === 1
    ? '1 color is locked and ignores palette edits'
    : `${count} colors are locked and ignore palette edits`;
}

export function defaultDuplicateName(name: string): string {
  return `${name} copy`.slice(0, NAME_MAX);
}
