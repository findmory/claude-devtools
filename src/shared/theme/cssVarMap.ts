// src/shared/theme/cssVarMap.ts
import { formatColor, mix, readableOn, type Rgba, withAlpha } from './color';

import type { Palette } from './palette';
import type { Roles } from './roles';

type VarFn = (r: Roles, p: Palette) => string;

const c = (x: Rgba): string => formatColor(x);
const a = (x: Rgba, alpha: number): string => formatColor(withAlpha(x, alpha));
const m = (x: Rgba, y: Rgba, t: number): string => formatColor(mix(x, y, t));
/** Text slightly softer than primary */
const soft = (r: Roles, t: number): string => m(r['text.primary'], r['surface.base'], t);

const ENTRIES: readonly (readonly [string, VarFn])[] = [
  // Surfaces, borders, text
  ['--color-surface', (r) => c(r['surface.base'])],
  ['--color-surface-raised', (r) => c(r['surface.raised'])],
  ['--color-surface-overlay', (r) => c(r['surface.overlay'])],
  ['--color-surface-sidebar', (r) => c(r['surface.sidebar'])],
  ['--color-border', (r) => c(r['border.default'])],
  ['--color-border-subtle', (r) => c(r['border.subtle'])],
  ['--color-border-emphasis', (r) => c(r['border.emphasis'])],
  ['--color-text', (r) => c(r['text.primary'])],
  ['--color-text-secondary', (r) => c(r['text.secondary'])],
  ['--color-text-muted', (r) => c(r['text.muted'])],

  // Scrollbar
  ['--scrollbar-thumb', (r) => a(r['text.primary'], 0.15)],
  ['--scrollbar-thumb-hover', (r) => a(r['text.primary'], 0.25)],
  ['--scrollbar-thumb-active', (r) => a(r['text.primary'], 0.35)],

  // Search highlight
  ['--highlight-bg', (r) => a(r.highlight, 0.7)],
  ['--highlight-bg-inactive', (r) => a(mix(r.highlight, r['surface.base'], 0.5), 0.5)],
  ['--highlight-text', (r) => c(r['text.primary'])],
  ['--highlight-text-inactive', (r) => c(r['text.primary'])],
  ['--highlight-ring', (r) => c(r.highlight)],

  // Your messages
  ['--chat-user-bg', (r) => c(r['user.bg'])],
  ['--chat-user-text', (r) => c(r['user.text'])],
  ['--chat-user-border', (r) => c(r['user.border'])],
  ['--chat-user-shadow', (r) => `0 1px 0 0 ${a(r['text.primary'], 0.03)}`],
  ['--chat-user-tag-bg', (r) => a(r['text.primary'], 0.08)],
  ['--chat-user-tag-text', (r) => soft(r, 0.1)],
  ['--chat-user-tag-border', (r) => a(r['text.primary'], 0.12)],

  // Tool items
  ['--tool-item-name', (r) => soft(r, 0.1)],
  ['--tool-item-summary', (r) => c(r['text.secondary'])],
  ['--tool-item-muted', (r) => c(r['text.muted'])],
  ['--tool-item-hover-bg', (r) => a(r['surface.raised'], 0.5)],
  ['--item-accent-output', (r) => c(r['text.secondary'])],
  ['--item-accent-thinking', (_r, p) => c(p.purple)],
  ['--item-accent-bash', (_r, p) => c(p.green)],
  ['--item-accent-file', (_r, p) => c(p.blue)],
  ['--item-accent-search', (_r, p) => c(p.cyan)],
  ['--item-accent-web', (_r, p) => c(p.pink)],
  ['--item-accent-agent', (_r, p) => c(p.orange)],
  ['--item-accent-mcp', (_r, p) => c(p.cyan)],
  ['--item-accent-skill', (_r, p) => c(p.yellow)],
  ['--item-accent-task', (_r, p) => c(p.green)],

  // Composer
  ['--composer-accent', (r) => c(r['composer.accent'])],
  ['--composer-accent-text', (r) => c(readableOn(r['composer.accent']))],

  // System and AI chrome
  ['--chat-system-bg', (r) => a(r['surface.raised'], 0.5)],
  ['--chat-system-text', (r) => soft(r, 0.15)],
  ['--chat-ai-border', (r) => c(r['border.default'])],
  ['--chat-ai-icon', (r) => c(r['text.muted'])],

  // Code
  ['--code-bg', (r) => c(r['code.bg'])],
  ['--code-header-bg', (r) => c(r['code.bg'])],
  ['--code-border', (r) => c(r['border.emphasis'])],
  ['--code-line-number', (r) => soft(r, 0.65)],
  ['--code-filename', (r) => c(r.link)],
  ['--syntax-string', (r) => c(r['syntax.string'])],
  ['--syntax-comment', (r) => c(r['syntax.comment'])],
  ['--syntax-number', (r) => c(r['syntax.number'])],
  ['--syntax-keyword', (r) => c(r['syntax.keyword'])],
  ['--syntax-type', (r) => c(r['syntax.type'])],
  ['--syntax-operator', (r) => c(r['syntax.operator'])],
  ['--syntax-function', (r) => c(r['syntax.function'])],
  ['--inline-code-bg', (r) => a(r['text.primary'], 0.08)],
  ['--inline-code-text', (r) => soft(r, 0.1)],

  // Diff
  ['--diff-added-bg', (r) => a(r['diff.added'], 0.15)],
  ['--diff-added-text', (r) => c(r['diff.added'])],
  ['--diff-added-border', (r) => c(r['diff.added'])],
  ['--diff-removed-bg', (r) => a(r['diff.removed'], 0.15)],
  ['--diff-removed-text', (r) => c(r['diff.removed'])],
  ['--diff-removed-border', (r) => c(r['diff.removed'])],

  // Prose
  ['--prose-heading', (r) => c(r['text.primary'])],
  ['--prose-body', (r) => c(r['text.primary'])],
  ['--prose-muted', (r) => c(r['text.secondary'])],
  ['--prose-link', (r) => c(r.link)],
  ['--prose-code-bg', (_r, p) => a(p.orange, 0.1)],
  ['--prose-code-text', (_r, p) => c(p.orange)],
  ['--prose-code-border', (_r, p) => a(p.orange, 0.22)],
  ['--prose-pre-bg', (r) => c(r['code.bg'])],
  ['--prose-pre-text', (r) => soft(r, 0.25)],
  ['--prose-pre-border', (r) => c(r['border.emphasis'])],
  ['--prose-blockquote-border', (r) => c(r['border.emphasis'])],
  ['--prose-table-border', (r) => c(r['border.default'])],
  ['--prose-table-header-bg', (r) => c(r['surface.raised'])],

  // Thinking
  ['--thinking-bg', (_r, p) => a(p.purple, 0.12)],
  ['--thinking-border', (_r, p) => a(p.purple, 0.35)],
  ['--thinking-text', (_r, p) => c(p.purple)],
  ['--thinking-text-muted', (r, p) => m(p.purple, r['text.primary'], 0.5)],
  ['--thinking-content-border', (_r, p) => a(p.purple, 0.25)],
  ['--thinking-content-text', (r, p) => m(p.purple, r['text.primary'], 0.75)],

  // Tool calls and results
  ['--tool-call-bg', (_r, p) => a(p.orange, 0.12)],
  ['--tool-call-border', (_r, p) => a(p.orange, 0.35)],
  ['--tool-call-text', (_r, p) => c(p.yellow)],
  ['--tool-call-code-bg', (_r, p) => a(p.orange, 0.08)],
  ['--tool-call-content-border', (_r, p) => a(p.orange, 0.25)],
  ['--tool-result-success-bg', (r) => a(r.success, 0.12)],
  ['--tool-result-success-border', (r) => a(r.success, 0.35)],
  ['--tool-result-success-text', (r) => c(r.success)],
  ['--tool-result-error-bg', (r) => a(r.error, 0.12)],
  ['--tool-result-error-border', (r) => a(r.error, 0.35)],
  ['--tool-result-error-text', (r) => c(r.error)],

  // Output blocks
  ['--output-bg', (r) => a(r['surface.raised'], 0.3)],
  ['--output-border', (r) => c(r['border.emphasis'])],
  ['--output-text', (r) => soft(r, 0.1)],
  ['--output-content-border', (r) => c(r['border.default'])],

  // Badges and tags
  ['--badge-error-bg', (r) => c(r.error)],
  ['--badge-error-text', (r) => c(readableOn(r.error))],
  ['--badge-warning-bg', (_r, p) => c(p.yellow)],
  ['--badge-warning-text', (_r, p) => c(readableOn(p.yellow))],
  ['--badge-success-bg', (r) => c(r.success)],
  ['--badge-success-text', (r) => c(readableOn(r.success))],
  ['--badge-info-bg', (r) => c(r.info)],
  ['--badge-info-text', (r) => c(readableOn(r.info))],
  ['--badge-neutral-bg', (r) => m(r['surface.base'], r['text.primary'], 0.2)],
  ['--badge-neutral-text', (r) => soft(r, 0.1)],
  ['--tag-bg', (r) => c(r['surface.raised'])],
  ['--tag-text', (r) => c(r['text.secondary'])],
  ['--tag-border', (r) => c(r['border.default'])],

  // Inline highlights
  ['--skill-highlight-bg', (r) => a(r['text.primary'], 0.08)],
  ['--skill-highlight-text', (r) => soft(r, 0.1)],
  ['--path-highlight-bg', (r) => a(r['text.primary'], 0.08)],
  ['--path-highlight-text', (r) => soft(r, 0.1)],

  // Interruptions, warnings, plan exit, error highlight
  ['--interruption-bg', (r) => a(r.error, 0.15)],
  ['--interruption-border', (r) => c(r.error)],
  ['--interruption-text', (r) => m(r.error, r['text.primary'], 0.5)],
  ['--warning-bg', (r) => a(r.warning, 0.15)],
  ['--warning-border', (r) => a(r.warning, 0.4)],
  ['--warning-text', (r) => c(r.warning)],
  ['--plan-exit-bg', (r) => a(r.success, 0.05)],
  ['--plan-exit-header-bg', (r) => a(r.success, 0.1)],
  ['--plan-exit-border', (r) => a(r.success, 0.25)],
  ['--plan-exit-text', (r) => c(r.success)],
  ['--error-highlight-ring', (r) => c(r.error)],
  ['--error-highlight-bg', (r) => a(r.error, 0.2)],

  // Keyboard keys
  ['--kbd-bg', (r) => c(r['surface.raised'])],
  ['--kbd-border', (r) => c(r['border.emphasis'])],
  ['--kbd-text', (r) => soft(r, 0.15)],

  // Cards
  ['--card-bg', (r) => c(r['card.bg'])],
  ['--card-border', (r) => c(r['surface.raised'])],
  ['--card-header-bg', (r) => m(r['surface.base'], r['text.primary'], 0.03)],
  ['--card-header-hover', (r) => m(r['surface.base'], r['text.primary'], 0.05)],
  ['--card-icon-muted', (r) => soft(r, 0.65)],
  ['--card-text-light', (r) => soft(r, 0.15)],
  ['--card-text-lighter', (r) => soft(r, 0.1)],
  ['--card-separator', (r) => m(r['surface.base'], r['text.primary'], 0.18)],

  // Context button
  ['--context-btn-bg', (r) => a(r['text.primary'], 0.08)],
  ['--context-btn-bg-hover', (r) => a(r['text.primary'], 0.14)],
  ['--context-btn-active-bg', (r) => a(r.accent, 0.45)],
  ['--context-btn-active-text', (r) => c(r['text.primary'])],

  // Skeletons
  ['--skeleton-base', (r) => m(r['surface.base'], r['text.primary'], 0.08)],
  ['--skeleton-base-light', (r) => m(r['surface.base'], r['text.primary'], 0.11)],
  ['--skeleton-base-dim', (r) => a(mix(r['surface.base'], r['text.primary'], 0.08), 0.6)],

  // Terminal (new)
  ['--ansi-black', (r) => c(r['ansi.black'])],
  ['--ansi-red', (r) => c(r['ansi.red'])],
  ['--ansi-green', (r) => c(r['ansi.green'])],
  ['--ansi-yellow', (r) => c(r['ansi.yellow'])],
  ['--ansi-blue', (r) => c(r['ansi.blue'])],
  ['--ansi-magenta', (r) => c(r['ansi.magenta'])],
  ['--ansi-cyan', (r) => c(r['ansi.cyan'])],
  ['--ansi-white', (r) => c(r['ansi.white'])],
  ['--ansi-bright-black', (r) => c(r['ansi.brightBlack'])],
  ['--ansi-bright-red', (r) => c(r['ansi.brightRed'])],
  ['--ansi-bright-green', (r) => c(r['ansi.brightGreen'])],
  ['--ansi-bright-yellow', (r) => c(r['ansi.brightYellow'])],
  ['--ansi-bright-blue', (r) => c(r['ansi.brightBlue'])],
  ['--ansi-bright-magenta', (r) => c(r['ansi.brightMagenta'])],
  ['--ansi-bright-cyan', (r) => c(r['ansi.brightCyan'])],
  ['--ansi-bright-white', (r) => c(r['ansi.brightWhite'])],
];

export const CSS_VARS: Record<string, VarFn> = Object.fromEntries(ENTRIES);
