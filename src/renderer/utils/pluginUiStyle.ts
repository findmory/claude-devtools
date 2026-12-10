/**
 * Style helpers for drawing plugin pane trees (see PluginUiRenderer).
 *
 * Plugins describe layout in Ink-like props: spacing and widths in character
 * cells, colors as Claude Code theme keys ("inactive", "merged") or raw CSS
 * colors. These map them onto the app's theme.
 */

import type { CSSProperties } from 'react';

/** Claude Code theme keys and design tokens → the app's colors */
const THEME_COLORS: Record<string, string> = {
  text: 'var(--color-text)',
  inverseText: 'var(--color-surface)',
  inactive: 'var(--color-text-muted)',
  subtle: 'var(--color-text-muted)',
  suggestion: '#60a5fa',
  remember: '#a78bfa',
  success: '#4ade80',
  error: '#f87171',
  warning: '#fbbf24',
  merged: '#a78bfa',
  claude: '#d97757',
  permission: '#818cf8',
  planMode: '#2dd4bf',
  autoAccept: '#c084fc',
  promptBorder: 'var(--color-border-emphasis)',
  bashBorder: '#f472b6',
  ide: '#60a5fa',
  diffAdded: 'rgba(74, 222, 128, 0.25)',
  diffRemoved: 'rgba(248, 113, 113, 0.25)',
  diffAddedDimmed: 'rgba(74, 222, 128, 0.12)',
  diffRemovedDimmed: 'rgba(248, 113, 113, 0.12)',
  diffAddedWord: 'rgba(74, 222, 128, 0.45)',
  diffRemovedWord: 'rgba(248, 113, 113, 0.45)',
  'surface-0': 'var(--color-surface)',
  'surface-1': 'var(--color-surface-raised)',
  'surface-2': 'var(--color-surface-overlay)',
  'surface-3': 'var(--color-surface-overlay)',
  'text-primary': 'var(--color-text)',
  'text-secondary': 'var(--color-text-secondary)',
  'text-muted': 'var(--color-text-muted)',
  'text-disabled': 'var(--color-text-muted)',
  border: 'var(--color-border)',
  'border-strong': 'var(--color-border-emphasis)',
  'border-stronger': 'var(--color-border-emphasis)',
  'text-accent': '#60a5fa',
  'fill-accent': '#3b82f6',
  'text-danger': '#f87171',
  'fill-danger': '#ef4444',
  'text-success': '#4ade80',
  'fill-success': '#22c55e',
  'text-warning': '#fbbf24',
  'fill-warning': '#f59e0b',
};

const HEX_RE = /^#[0-9a-f]{3,8}$/i;
const FUNC_RE = /^(?:rgb|rgba|hsl|hsla)\([\d\s.,%/]+\)$/i;
const NAME_RE = /^[a-z]+$/i;

/** A CSS color for a plugin color, or undefined when it is not a safe color. */
export function colorOf(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  if (THEME_COLORS[value]) return THEME_COLORS[value];
  const raw = value.replace(/^ansi:/, '');
  if (HEX_RE.test(raw) || FUNC_RE.test(raw)) return raw;
  // Ink names such as "redBright" → "red"
  const name = raw.replace(/Bright$/, '');
  return NAME_RE.test(name) ? name : undefined;
}

/** px per cell for numeric spacing */
const CELL_PX = 6;
const NAMED_SPACE: Record<string, number> = { xs: 2, sm: 4, md: 8, lg: 12, xl: 16 };

/** Spacing in px for a plugin Space value (cells, or a named step). */
export function spaceOf(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value * CELL_PX;
  if (typeof value === 'string' && value in NAMED_SPACE) return NAMED_SPACE[value];
  return undefined;
}

/** A width or height: numbers are character cells, strings pass when they look like CSS sizes. */
export function sizeOf(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}ch`;
  if (typeof value === 'string' && /^\d{1,6}(?:\.\d{1,3})?(?:%|px|ch|em|rem)?$/.test(value))
    return value;
  return undefined;
}

const SPACE_PROPS: [string, (keyof CSSProperties)[]][] = [
  ['margin', ['margin']],
  ['marginX', ['marginLeft', 'marginRight']],
  ['marginY', ['marginTop', 'marginBottom']],
  ['marginTop', ['marginTop']],
  ['marginBottom', ['marginBottom']],
  ['marginLeft', ['marginLeft']],
  ['marginRight', ['marginRight']],
  ['padding', ['padding']],
  ['paddingX', ['paddingLeft', 'paddingRight']],
  ['paddingY', ['paddingTop', 'paddingBottom']],
  ['paddingTop', ['paddingTop']],
  ['paddingBottom', ['paddingBottom']],
  ['paddingLeft', ['paddingLeft']],
  ['paddingRight', ['paddingRight']],
  ['gap', ['gap']],
  ['columnGap', ['columnGap']],
  ['rowGap', ['rowGap']],
];

const FLEX_ENUMS: Record<string, readonly string[]> = {
  flexDirection: ['row', 'column', 'row-reverse', 'column-reverse'],
  flexWrap: ['nowrap', 'wrap', 'wrap-reverse'],
  alignItems: ['flex-start', 'center', 'flex-end', 'stretch'],
  alignSelf: ['flex-start', 'center', 'flex-end', 'auto'],
  justifyContent: [
    'flex-start',
    'center',
    'flex-end',
    'space-between',
    'space-around',
    'space-evenly',
  ],
};

/** CSS for a Box. Like Ink, a Box is a row flex container that may shrink. */
export function boxStyle(props: Record<string, unknown>): CSSProperties {
  const style: Record<string, unknown> = {
    display: props.display === 'none' ? 'none' : 'flex',
    flexDirection: 'row',
    flexShrink: 1,
    minWidth: 0,
  };
  for (const [prop, allowed] of Object.entries(FLEX_ENUMS)) {
    const v = props[prop];
    if (typeof v === 'string' && allowed.includes(v)) style[prop] = v;
  }
  for (const prop of ['flexGrow', 'flexShrink'] as const) {
    const v = props[prop];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) style[prop] = v;
  }
  for (const [prop, targets] of SPACE_PROPS) {
    const px = spaceOf(props[prop]);
    if (px !== undefined) for (const t of targets) style[t] = px;
  }
  for (const prop of ['width', 'height', 'minWidth', 'minHeight'] as const) {
    const size = sizeOf(props[prop]);
    if (size) style[prop] = size;
  }
  const bg = colorOf(props.backgroundColor);
  if (bg) style.backgroundColor = bg;
  if (typeof props.borderStyle === 'string' && props.borderStyle) {
    style.border = `1px solid ${colorOf(props.borderColor) ?? 'var(--color-border-emphasis)'}`;
    style.borderRadius = props.borderStyle === 'round' ? 6 : 2;
    if (props.borderDimColor === true) style.opacity = 0.7;
  }
  if (props.overflow === 'hidden') style.overflow = 'hidden';
  if (props.overflowY === 'scroll') style.overflowY = 'auto';
  if (props.overflowX === 'scroll') style.overflowX = 'auto';
  if (props.mono === true) style.fontFamily = 'var(--font-mono, ui-monospace, monospace)';
  return style as CSSProperties;
}

const TEXT_SIZES: Record<string, string> = {
  caption: '10px',
  footnote: '11px',
  body: '12px',
  heading: '14px',
  title: '16px',
};

const WEIGHTS: Record<string, number> = { regular: 400, medium: 500, semibold: 600, bold: 700 };

/** CSS for a Text run. */
export function textStyle(props: Record<string, unknown>): CSSProperties {
  const style: CSSProperties = {};
  const color = colorOf(props.color);
  if (color) style.color = color;
  else if (props.dimColor === true) style.color = 'var(--color-text-muted)';
  const bg = colorOf(props.backgroundColor);
  if (bg) style.backgroundColor = bg;
  if (typeof props.weight === 'string' && WEIGHTS[props.weight]) {
    style.fontWeight = WEIGHTS[props.weight];
  } else if (props.bold === true) style.fontWeight = 600;
  if (props.italic === true) style.fontStyle = 'italic';
  const lines = [
    props.underline === true && 'underline',
    props.strikethrough === true && 'line-through',
  ]
    .filter(Boolean)
    .join(' ');
  if (lines) style.textDecoration = lines;
  if (typeof props.size === 'string' && TEXT_SIZES[props.size])
    style.fontSize = TEXT_SIZES[props.size];
  if (props.mono === true) style.fontFamily = 'var(--font-mono, ui-monospace, monospace)';
  if (props.tabular === true) style.fontVariantNumeric = 'tabular-nums';
  if (props.inverse === true) {
    style.backgroundColor = style.color ?? 'var(--color-text)';
    style.color = 'var(--color-surface)';
  }
  return style;
}

/** Whether a Text should stay on one line and cut with an ellipsis. */
export function isTruncating(props: Record<string, unknown>): boolean {
  return (
    typeof props.wrap === 'string' && (props.wrap.startsWith('truncate') || props.wrap === 'end')
  );
}

const MAX_SVG_LENGTH = 200_000;

/**
 * A data URL for a plugin's SVG source, drawn through <img> so scripts and
 * event handlers in it never run. Null when it is not an SVG document.
 */
export function svgDataUrl(source: unknown): string | null {
  if (typeof source !== 'string' || source.length > MAX_SVG_LENGTH) return null;
  if (!/^\s*<svg[\s>]/i.test(source)) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}

/** Only http(s) and mailto links open outside the app. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  return /^(?:https?:|mailto:)/i.test(value) ? value : null;
}
