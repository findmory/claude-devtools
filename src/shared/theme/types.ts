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

export interface ThemeFile {
  $schema?: string;
  version: 1;
  id: string;
  name: string;
  palette: PaletteInput;
  /** Role overrides (role key -> color or slot name) and pinned variables (`--name` -> raw CSS value) */
  roles?: Record<string, string>;
  /** Region overrides. Applied in Plan 4. */
  regions?: Record<string, Record<string, string>>;
}

export interface ResolvedTheme {
  id: string;
  name: string;
  vars: Record<string, string>;
  isDarkBackground: boolean;
  /** One message per ignored pinned variable. Omitted when there are none. */
  warnings?: string[];
}
