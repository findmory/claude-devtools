// src/shared/theme/schema.ts
// Tolerant parser for native theme files. Used for files on disk, imports and pasted JSON.
import { slugifyThemeId, THEME_ID_RE } from './ids';
import { isPaletteSlot } from './palette';
import { isSafePin } from './resolve';
import { isRoleKey } from './roles';
import {
  type PaletteInput,
  REGION_KEYS,
  REGION_PROPS,
  type RegionKey,
  type RegionOverride,
  type RegionOverrides,
  type RegionProp,
  THEME_SCHEMA,
  type ThemeFile,
} from './types';

export interface ParseThemeOptions {
  /** Use this id instead of the file's own. The store passes the file name; imports pass a fresh slug. */
  id?: string;
}

export interface ParseThemeResult {
  /** Present when the file is usable. Invalid fields are dropped and listed in `errors`. */
  theme?: ThemeFile;
  errors: string[];
  warnings: string[];
}

const TOP_LEVEL_KEYS = new Set(['$schema', 'version', 'id', 'name', 'palette', 'roles', 'regions']);
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NAME_MAX = 100;

/** `#rgb`, `#rrggbb` or `#rrggbbaa` */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const show = (value: unknown): string => JSON.stringify(value) ?? String(value);

function isRegionKey(key: string): key is RegionKey {
  return (REGION_KEYS as readonly string[]).includes(key);
}

function isRegionProp(key: string): key is RegionProp {
  return (REGION_PROPS as readonly string[]).includes(key);
}

function parseName(value: unknown, errors: string[]): string | null {
  if (typeof value !== 'string' || value.trim().length === 0) {
    errors.push('name is required');
    return null;
  }
  if (value.trim().length > NAME_MAX) {
    errors.push(`name is longer than ${NAME_MAX} characters`);
    return null;
  }
  return value.trim();
}

function parseId(
  value: unknown,
  name: string | null,
  options: ParseThemeOptions,
  errors: string[]
): string | null {
  if (options.id !== undefined) {
    if (THEME_ID_RE.test(options.id)) return options.id;
    errors.push(`id: ${show(options.id)} is not a valid id (a-z, 0-9, -)`);
    return null;
  }
  if (value === undefined) return name === null ? null : slugifyThemeId(name, []);
  if (typeof value === 'string' && THEME_ID_RE.test(value)) return value;
  errors.push(`id: ${show(value)} is not a valid id (a-z, 0-9, -)`);
  return null;
}

function parsePalette(value: unknown, errors: string[], warnings: string[]): PaletteInput | null {
  if (!isPlainObject(value)) {
    errors.push('palette is required and must be an object');
    return null;
  }
  const kept: [string, string][] = [];
  for (const [slot, color] of Object.entries(value)) {
    if (!isPaletteSlot(slot)) {
      warnings.push(`palette.${slot}: unknown slot ignored`);
    } else if (isHexColor(color)) {
      kept.push([slot, color]);
    } else {
      errors.push(`palette.${slot}: ${show(color)} is not a color`);
    }
  }
  const palette = Object.fromEntries(kept) as Partial<PaletteInput>;
  let complete = true;
  for (const required of ['background', 'foreground'] as const) {
    if (!kept.some(([slot]) => slot === required)) {
      errors.push(`palette.${required} is required`);
      complete = false;
    }
  }
  return complete ? (palette as PaletteInput) : null;
}

function isRoleValue(value: unknown): value is string {
  return (
    typeof value === 'string' && (isHexColor(value) || isPaletteSlot(value) || isRoleKey(value))
  );
}

function parseRoles(
  value: unknown,
  errors: string[],
  warnings: string[]
): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    errors.push('roles must be an object');
    return undefined;
  }
  const kept: [string, string][] = [];
  for (const [key, role] of Object.entries(value)) {
    if (key.startsWith('--')) {
      if (typeof role === 'string' && isSafePin(key, role)) kept.push([key, role]);
      else errors.push(`roles.${key}: ${show(role)} is not an allowed pinned value`);
    } else if (!isRoleKey(key)) {
      warnings.push(`roles.${key}: unknown role ignored`);
    } else if (isRoleValue(role)) {
      kept.push([key, role]);
    } else {
      errors.push(`roles.${key}: ${show(role)} is not a color, palette slot or role`);
    }
  }
  return Object.fromEntries(kept);
}

function parseRegion(
  region: RegionKey,
  value: unknown,
  errors: string[],
  warnings: string[]
): RegionOverride | null {
  if (!isPlainObject(value)) {
    errors.push(`regions.${region} must be an object`);
    return null;
  }
  const kept: [RegionProp, string][] = [];
  for (const [prop, color] of Object.entries(value)) {
    if (!isRegionProp(prop)) {
      warnings.push(`regions.${region}.${prop}: unknown property ignored`);
    } else if (typeof color === 'string' && (isHexColor(color) || isPaletteSlot(color))) {
      kept.push([prop, color]);
    } else {
      errors.push(`regions.${region}.${prop}: ${show(color)} is not a color or palette slot`);
    }
  }
  return kept.length > 0 ? (Object.fromEntries(kept) as RegionOverride) : null;
}

function parseRegions(
  value: unknown,
  errors: string[],
  warnings: string[]
): RegionOverrides | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    errors.push('regions must be an object');
    return undefined;
  }
  const kept: [RegionKey, RegionOverride][] = [];
  for (const [key, region] of Object.entries(value)) {
    if (!isRegionKey(key)) {
      warnings.push(`regions.${key}: unknown region ignored`);
      continue;
    }
    const parsed = parseRegion(key, region, errors, warnings);
    if (parsed) kept.push([key, parsed]);
  }
  return Object.fromEntries(kept) as RegionOverrides;
}

/**
 * Parses a native theme file. Never throws.
 * - Missing or invalid `name`, `palette.background` or `palette.foreground`, a bad `id`
 *   or an unsupported `version` make the file unusable: `theme` is omitted.
 * - Any other bad value is dropped and reported in `errors`.
 * - Unknown keys, slots, roles, regions and region properties are dropped with a warning.
 */
export function parseThemeFile(input: unknown, options: ParseThemeOptions = {}): ParseThemeResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isPlainObject(input)) return { errors: ['Theme must be a JSON object'], warnings };

  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) warnings.push(`Unknown key "${key}" ignored`);
  }
  const fields = new Map(Object.entries(input));
  const schema = fields.get('$schema');
  if (schema !== undefined && schema !== THEME_SCHEMA) {
    warnings.push(`$schema: expected "${THEME_SCHEMA}"`);
  }
  const version = fields.get('version');
  const versionOk = version === undefined || version === 1;
  if (!versionOk) errors.push(`version: ${show(version)} is not supported (expected 1)`);

  const name = parseName(fields.get('name'), errors);
  const id = parseId(fields.get('id'), name, options, errors);
  const palette = parsePalette(fields.get('palette'), errors, warnings);
  const roles = parseRoles(fields.get('roles'), errors, warnings);
  const regions = parseRegions(fields.get('regions'), errors, warnings);

  if (!versionOk || name === null || id === null || palette === null) return { errors, warnings };
  const theme: ThemeFile = {
    $schema: THEME_SCHEMA,
    version: 1,
    id,
    name,
    palette,
    ...(roles ? { roles } : {}),
    ...(regions ? { regions } : {}),
  };
  return { theme, errors, warnings };
}
