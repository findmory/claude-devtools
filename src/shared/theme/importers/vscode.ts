// src/shared/theme/importers/vscode.ts
// Converts a parsed VS Code color theme into a native theme file. Pure; see the spec's
// "VS Code theme import" tables. `include` is not followed.
import { parseColor, toHex } from '../color';
import {
  PALETTE_SLOTS,
  type PaletteInput,
  type PaletteSlot,
  type RegionKey,
  type RegionOverride,
  type RegionOverrides,
  type RegionProp,
  THEME_SCHEMA,
  type ThemeFile,
} from '../types';

import type { RoleKey } from '../roles';

export interface VscodeImportOptions {
  id: string;
  /** Overrides the file's `name`. Dark 2026's generated source has none. */
  name?: string;
}

export interface VscodeImportResult {
  theme: ThemeFile;
  warnings: string[];
  /** Every `colors` key that fed the theme, sorted */
  usedKeys: string[];
  /** Number of valid `colors` keys that fed nothing */
  unmappedCount: number;
}

interface TokenRule {
  selector: string;
  foreground: string;
}

const DEFAULT_NAME = 'Imported theme';

const PALETTE_KEYS: readonly (readonly [PaletteSlot, readonly string[]])[] = [
  ['background', ['editor.background']],
  ['foreground', ['editor.foreground', 'foreground']],
  ['selection', ['editor.selectionBackground']],
  ['currentLine', ['editor.lineHighlightBackground']],
  ['red', ['charts.red', 'terminal.ansiRed', 'errorForeground']],
  ['orange', ['charts.orange']],
  ['yellow', ['charts.yellow', 'terminal.ansiYellow']],
  ['green', ['charts.green', 'terminal.ansiGreen']],
  ['blue', ['charts.blue', 'terminal.ansiBlue']],
  ['cyan', ['terminal.ansiCyan']],
  ['purple', ['charts.purple', 'terminal.ansiMagenta']],
];

const ANSI_NAMES = [
  'Black',
  'Red',
  'Green',
  'Yellow',
  'Blue',
  'Magenta',
  'Cyan',
  'White',
  'BrightBlack',
  'BrightRed',
  'BrightGreen',
  'BrightYellow',
  'BrightBlue',
  'BrightMagenta',
  'BrightCyan',
  'BrightWhite',
] as const;

const ROLE_KEYS_MAP: readonly (readonly [RoleKey, readonly string[]])[] = [
  ['surface.raised', ['editorWidget.background']],
  ['surface.overlay', ['menu.background', 'quickInput.background']],
  ['surface.sidebar', ['sideBar.background']],
  ['surface.hover', ['list.hoverBackground']],
  ['text.secondary', ['descriptionForeground']],
  ['text.muted', ['disabledForeground', 'input.placeholderForeground']],
  ['border.default', ['widget.border', 'panel.border']],
  ['border.emphasis', ['input.border', 'dropdown.border']],
  ['accent', ['focusBorder', 'button.background']],
  ['link', ['textLink.foreground']],
  ['error', ['errorForeground']],
  ['warning', ['editorWarning.foreground', 'list.warningForeground']],
  ['info', ['editorInfo.foreground']],
  ['success', ['gitDecoration.addedResourceForeground']],
  ['diff.addedBg', ['diffEditor.insertedLineBackground', 'diffEditor.insertedTextBackground']],
  ['diff.removedBg', ['diffEditor.removedLineBackground', 'diffEditor.removedTextBackground']],
  ['search.highlight', ['editor.findMatchHighlightBackground']],
  ['search.highlightActive', ['editor.findMatchBackground']],
  ...ANSI_NAMES.map(
    (n) =>
      [`ansi.${n.charAt(0).toLowerCase()}${n.slice(1)}` as RoleKey, [`terminal.ansi${n}`]] as const
  ),
];

/** Representative TextMate scope per syntax role */
const SYNTAX_SCOPES: readonly (readonly [RoleKey, string])[] = [
  ['syntax.keyword', 'keyword.control'],
  ['syntax.string', 'string.quoted.double'],
  ['syntax.number', 'constant.numeric'],
  ['syntax.function', 'entity.name.function'],
  ['syntax.type', 'entity.name.type'],
  ['syntax.comment', 'comment.line'],
  ['syntax.variable', 'variable.other'],
  ['syntax.operator', 'keyword.operator'],
  ['syntax.punctuation', 'punctuation.separator'],
];

/** Region property -> VS Code keys, first present wins */
const REGION_KEYS_MAP: readonly (readonly [RegionKey, RegionProp, readonly string[]])[] = [
  ['chrome', 'background', ['titleBar.activeBackground', 'editorGroupHeader.tabsBackground']],
  ['chrome', 'text', ['titleBar.activeForeground', 'tab.activeForeground']],
  ['chrome', 'textMuted', ['titleBar.inactiveForeground', 'tab.inactiveForeground']],
  ['chrome', 'border', ['titleBar.border', 'editorGroupHeader.tabsBorder', 'tab.border']],
  ['chrome', 'accent', ['tab.activeBorderTop', 'tab.selectedBorderTop']],
  ['composer', 'background', ['agentsChatInput.background', 'input.background']],
  ['composer', 'text', ['agentsChatInput.foreground', 'input.foreground']],
  [
    'composer',
    'textMuted',
    ['agentsChatInput.placeholderForeground', 'input.placeholderForeground'],
  ],
  ['composer', 'border', ['agentsChatInput.border', 'input.border']],
  ['composer', 'accent', ['agentsChatInput.focusBorder']],
  ['you', 'background', ['chat.requestBubbleBackground']],
  ['you', 'border', ['chat.requestBorder']],
  ['claude.code', 'background', ['textCodeBlock.background', 'textPreformat.background']],
  ['claude.code', 'text', ['textPreformat.foreground']],
  ['claude.code', 'border', ['textPreformat.border']],
  ['claude.thinking', 'background', ['textBlockQuote.background']],
  ['claude.thinking', 'border', ['textBlockQuote.border']],
  ['claude.tools', 'background', ['editorWidget.background']],
  ['claude.tools', 'text', ['editorWidget.foreground']],
  ['claude.tools', 'border', ['editorWidget.border']],
  ['sessions', 'background', ['sideBar.background']],
  ['sessions', 'text', ['sideBar.foreground']],
  ['sessions', 'border', ['sideBar.border']],
  ['right', 'background', ['panel.background', 'terminal.background']],
  ['right', 'text', ['terminal.foreground']],
  ['right', 'border', ['panel.border']],
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A VS Code color string as lowercase hex, or null */
function colorOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const parsed = parseColor(value);
  return parsed ? toHex(parsed) : null;
}

function readColors(value: unknown, warnings: string[]): Map<string, string> {
  const colors = new Map<string, string>();
  if (!isPlainObject(value)) return colors;
  for (const [key, raw] of Object.entries(value)) {
    if (raw === null) continue;
    const color = colorOf(raw);
    if (color) colors.set(key, color);
    else warnings.push(`colors.${key}: ${JSON.stringify(raw)} is not a color`);
  }
  return colors;
}

/** Plain selectors only: descendant selectors ("a b") and exclusions ("a - b") are skipped. */
function selectorsOf(scope: unknown): string[] {
  const parts = Array.isArray(scope) ? scope : [scope];
  return parts
    .filter((p): p is string => typeof p === 'string')
    .flatMap((p) => p.split(','))
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.includes(' ') && !s.startsWith('-'));
}

interface TokenColors {
  rules: TokenRule[];
  /** From a rule with no scope: the editor's default text and background */
  defaultForeground: string | null;
  defaultBackground: string | null;
}

function readTokenColors(value: unknown, warnings: string[]): TokenColors {
  const result: TokenColors = { rules: [], defaultForeground: null, defaultBackground: null };
  if (value === undefined) return result;
  if (typeof value === 'string') {
    warnings.push(
      `tokenColors points to "${value}", which is not followed; syntax colors use defaults`
    );
    return result;
  }
  if (!Array.isArray(value)) {
    warnings.push('tokenColors is not a list; syntax colors use defaults');
    return result;
  }
  for (const rule of value) {
    if (!isPlainObject(rule) || !isPlainObject(rule.settings)) continue;
    const foreground = colorOf(rule.settings.foreground);
    if (rule.scope === undefined) {
      result.defaultForeground ??= foreground;
      result.defaultBackground ??= colorOf(rule.settings.background);
      continue;
    }
    if (!foreground) continue;
    for (const selector of selectorsOf(rule.scope)) result.rules.push({ selector, foreground });
  }
  return result;
}

/**
 * The foreground VS Code would use for `scope`: the rule whose selector is the longest
 * dot-prefix of the scope wins, and a later rule wins a tie.
 */
export function effectiveTokenColor(rules: readonly TokenRule[], scope: string): string | null {
  let best: TokenRule | null = null;
  for (const rule of rules) {
    const matches = scope === rule.selector || scope.startsWith(`${rule.selector}.`);
    if (matches && (!best || rule.selector.length >= best.selector.length)) best = rule;
  }
  return best?.foreground ?? null;
}

export function importVscodeTheme(
  input: Record<string, unknown>,
  options: VscodeImportOptions
): VscodeImportResult {
  const warnings: string[] = [];
  if (typeof input.include === 'string') {
    warnings.push(`include "${input.include}" is not followed, so colors it would add are missing`);
  }
  const colors = readColors(input.colors, warnings);
  const tokens = readTokenColors(input.tokenColors, warnings);
  const used = new Set<string>();
  const pick = (keys: readonly string[]): string | null => {
    for (const key of keys) {
      const value = colors.get(key);
      if (value) {
        used.add(key);
        return value;
      }
    }
    return null;
  };
  const token = (scope: string): string | null => effectiveTokenColor(tokens.rules, scope);

  // Palette
  const slots = new Map<PaletteSlot, string>();
  for (const [slot, keys] of PALETTE_KEYS) {
    const value = pick(keys);
    if (value) slots.set(slot, value);
  }
  if (!slots.has('background') && tokens.defaultBackground) {
    slots.set('background', tokens.defaultBackground);
  }
  if (!slots.has('foreground') && tokens.defaultForeground) {
    slots.set('foreground', tokens.defaultForeground);
  }
  const comment = token('comment');
  if (comment) slots.set('comment', comment);
  const typeColor = token('entity.name.type');
  if (!slots.has('cyan') && typeColor) slots.set('cyan', typeColor);
  const keyword = token('keyword.control');
  if (keyword && ![...slots.values()].includes(keyword)) slots.set('pink', keyword);
  const palette = Object.fromEntries(
    PALETTE_SLOTS.flatMap((slot) => {
      const value = slots.get(slot);
      return value ? [[slot, value] as const] : [];
    })
  ) as PaletteInput;

  // Roles
  const roleEntries: [string, string][] = [];
  for (const [role, keys] of ROLE_KEYS_MAP) {
    const value = pick(keys);
    if (value) roleEntries.push([role, value]);
  }
  for (const [role, scope] of SYNTAX_SCOPES) {
    const value = token(scope);
    if (value) roleEntries.push([role, value]);
  }

  // Regions
  const regionEntries = new Map<RegionKey, [RegionProp, string][]>();
  for (const [region, prop, keys] of REGION_KEYS_MAP) {
    const value = pick(keys);
    if (!value) continue;
    const list = regionEntries.get(region) ?? [];
    list.push([prop, value]);
    regionEntries.set(region, list);
  }
  const regions = Object.fromEntries(
    [...regionEntries].map(([region, props]) => [
      region,
      Object.fromEntries(props) as RegionOverride,
    ])
  ) as RegionOverrides;

  const fileName = typeof input.name === 'string' ? input.name.trim() : '';
  const theme: ThemeFile = {
    $schema: THEME_SCHEMA,
    version: 1,
    id: options.id,
    name: options.name ?? (fileName || DEFAULT_NAME),
    palette,
    ...(roleEntries.length > 0 ? { roles: Object.fromEntries(roleEntries) } : {}),
    ...(regionEntries.size > 0 ? { regions } : {}),
  };
  const compare = (a: string, b: string): number => (a < b ? -1 : Number(a > b));
  return {
    theme,
    warnings,
    usedKeys: [...used].sort(compare),
    unmappedCount: [...colors.keys()].filter((k) => !used.has(k)).length,
  };
}
