export const PALETTE_SLOTS = [
  'background',
  'foreground',
  'selection',
  'currentLine',
  'comment',
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
] as const;

export type PaletteSlot = (typeof PALETTE_SLOTS)[number];

export type PaletteInput = { background: string; foreground: string } & Partial<
  Record<PaletteSlot, string>
>;

/** Region keys, from the spec's Layer 3. Sub-areas of `claude` use a dot. */
export const REGION_KEYS = [
  'chrome',
  'composer',
  'you',
  'claude',
  'claude.prose',
  'claude.code',
  'claude.thinking',
  'claude.tools',
  'sessions',
  'right',
] as const;

export type RegionKey = (typeof REGION_KEYS)[number];

/** Properties a region override may set */
export const REGION_PROPS = ['background', 'text', 'textMuted', 'border', 'accent'] as const;

export type RegionProp = (typeof REGION_PROPS)[number];

/** Each value is a palette slot name or a hex color */
export type RegionOverride = Partial<Record<RegionProp, string>>;

export type RegionOverrides = Partial<Record<RegionKey, RegionOverride>>;

export const THEME_SCHEMA = 'claude-devtools-theme/v1';

export interface ThemeFile {
  $schema?: string;
  version: 1;
  id: string;
  name: string;
  palette: PaletteInput;
  /** Role overrides (role key -> color or slot name) and pinned variables (`--name` -> raw CSS value) */
  roles?: Record<string, string>;
  /** Region overrides. Validated and stored now; `resolveTheme` ignores them until Plan 4. */
  regions?: RegionOverrides;
}

export interface ResolvedTheme {
  id: string;
  name: string;
  vars: Record<string, string>;
  isDarkBackground: boolean;
  /** One message per ignored pinned variable. Omitted when there are none. */
  warnings?: string[];
}

/** One row in the theme picker */
export interface ThemeListEntry {
  id: string;
  name: string;
  builtIn: boolean;
  /** Lowercase hex palette colors for a swatch strip: background, foreground, purple, blue, green, yellow, red, pink */
  swatches: string[];
  /** Problems found in the file. A custom entry without `swatches` could not be loaded. */
  errors?: string[];
}

/** follow-palette drops pinned `--` variables; exact keeps everything */
export type ThemeDuplicateMode = 'follow-palette' | 'exact';
