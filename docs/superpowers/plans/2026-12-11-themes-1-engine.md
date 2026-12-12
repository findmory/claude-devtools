# Themes, Plan 1: Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dark/light/system theme switch with a theme engine (palette → roles → CSS variables) that reproduces today's two looks exactly as the built-in themes Default Dark and Default Light.

**Architecture:** Pure modules in `src/shared/theme/` turn a theme file into a map of CSS variables. The renderer writes them into one `<style id="theme-vars">` block using `:root:root`, caches that CSS in localStorage for first paint, and sets `data-appearance` and `data-theme-rev` on `<html>`. Config stores `appearance.themeId` in place of `general.theme`. No visible change when this plan is done.

**Tech Stack:** TypeScript 5, React 18, Zustand 4, Electron 28, Vitest (happy-dom), tsx for scripts.

**Spec:** `docs/superpowers/specs/2026-12-11-themes-design.md`. This plan covers delivery step 1 ("Engine"). Plans 2 to 4 are outlined at the end.

## Global Constraints

- Package manager is pnpm. In this worktree, put node on PATH first: `export PATH="$HOME/.nvm/versions/node/v22.17.1/bin:$PATH"`. Run `pnpm install` once before Task 1.
- Vitest only picks up `test/**/*.test.ts` (no `.tsx`). All logic goes in `.ts` modules.
- Import order: external packages, then path aliases (`@main`, `@renderer`, `@shared`), then relative imports.
- Renderer utils and hooks have no barrel files. Import directly from the file.
- Theme files: `"$schema": "claude-devtools-theme/v1"`, `"version": 1`. Built-in ids are `default-dark` and `default-light`.
- Palette slots, in this order: `background`, `foreground`, `selection`, `currentLine`, `comment`, `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `purple`, `pink`.
- Color output format: opaque colors as lowercase `#rrggbb`, translucent as `rgba(r, g, b, a)` with `a` rounded to at most 3 decimals.
- Theme CSS selector is `:root:root` so it beats `index.css` `:root` regardless of load order.
- localStorage key for the first-paint cache: `claude-devtools-theme-css`. Value: JSON `{ "css": string, "appearance": "dark" | "light" }`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File Structure

| File | Responsibility |
|---|---|
| `src/shared/theme/cssVarParser.ts` | Parse CSS text into `{ selector: { --var: value } }` |
| `src/shared/theme/color.ts` | Parse, format, mix, alpha, luminance, contrast |
| `src/shared/theme/types.ts` | `ThemeFile`, palette types, `ResolvedTheme` |
| `src/shared/theme/palette.ts` | Palette slots and fallback chains |
| `src/shared/theme/roles.ts` | Role keys and their derivation |
| `src/shared/theme/cssVarMap.ts` | Every CSS variable as a function of roles and palette |
| `src/shared/theme/resolve.ts` | `resolveTheme()` and `buildThemeCss()` |
| `src/shared/theme/builtins/default-dark.json`, `default-light.json` | Built-in themes |
| `src/shared/theme/builtins/index.ts` | `BUILTIN_THEMES`, `DEFAULT_THEME_ID`, `getBuiltinTheme()` |
| `scripts/theme/extract-css-vars.ts` | One-off: write today's variables to fixtures |
| `scripts/theme/generate-default-pins.ts` | Write pinned variables into the two default built-ins |
| `test/fixtures/theme/default-dark.vars.json`, `default-light.vars.json` | Today's values, the source of truth for "no visible change" |
| `src/renderer/utils/applyTheme.ts` | Write theme CSS into the DOM and the cache |
| `src/renderer/hooks/useTheme.ts` | `useApplyTheme()` (App root) and `useTheme()` (readers) |
| `src/renderer/components/terminal/xtermTheme.ts` | Build the xterm theme from CSS variables |

---

### Task 1: Snapshot today's CSS variables

**Files:**
- Create: `src/shared/theme/cssVarParser.ts`
- Create: `scripts/theme/extract-css-vars.ts`
- Create: `test/fixtures/theme/default-dark.vars.json`, `test/fixtures/theme/default-light.vars.json` (generated)
- Test: `test/shared/theme/cssVarParser.test.ts`

**Interfaces:**
- Produces: `parseCssVarBlocks(css: string): Record<string, Record<string, string>>`. Keys are trimmed selectors, values map `--name` to the trimmed value with comments removed.
- Produces: the two fixture files, each a flat `{ "--name": "value" }` object with 146 entries.

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/cssVarParser.test.ts
import { describe, expect, it } from 'vitest';

import { parseCssVarBlocks } from '../../../src/shared/theme/cssVarParser';

describe('parseCssVarBlocks', () => {
  it('collects custom properties per selector and strips comments', () => {
    const css = `
      :root {
        --a: #141416; /* main */
        --b: rgba(255, 255, 255, 0.05);
        --shadow: 0 1px 0 0 rgba(255, 255, 255, 0.03);
        color: red;
      }
      :root.light { --a: #f9f9f7; }
      body { font-family: x; }
    `;
    expect(parseCssVarBlocks(css)).toEqual({
      ':root': {
        '--a': '#141416',
        '--b': 'rgba(255, 255, 255, 0.05)',
        '--shadow': '0 1px 0 0 rgba(255, 255, 255, 0.03)',
      },
      ':root.light': { '--a': '#f9f9f7' },
    });
  });

  it('ignores nested at-rule wrappers by only reading innermost blocks', () => {
    const css = `@media (x) { .a { --v: 1px; } }`;
    expect(parseCssVarBlocks(css)).toEqual({ '.a': { '--v': '1px' } });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/cssVarParser.test.ts`
Expected: FAIL, cannot resolve `cssVarParser`.

- [ ] **Step 3: Implement**

```ts
// src/shared/theme/cssVarParser.ts
/**
 * Minimal CSS custom-property reader. Reads only innermost `selector { ... }`
 * blocks and only `--name: value` declarations. Used by scripts and tests.
 */
export function parseCssVarBlocks(css: string): Record<string, Record<string, string>> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const result: Record<string, Record<string, string>> = {};
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(withoutComments)) !== null) {
    const selector = match[1].trim().split('\n').pop()!.trim();
    const vars: Record<string, string> = {};
    for (const decl of match[2].split(';')) {
      const m = /^\s*(--[a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/.exec(decl);
      if (m) vars[m[1]] = m[2].replace(/\s+/g, ' ');
    }
    if (Object.keys(vars).length > 0) result[selector] = { ...result[selector], ...vars };
  }
  return result;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/cssVarParser.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the extraction script**

```ts
// scripts/theme/extract-css-vars.ts
// One-off: snapshot today's theme variables. Run before index.css loses `:root.light` (Task 8).
import * as fs from 'fs';
import * as path from 'path';

import { parseCssVarBlocks } from '../../src/shared/theme/cssVarParser';

const root = path.resolve(__dirname, '../..');
const css = fs.readFileSync(path.join(root, 'src/renderer/index.css'), 'utf8');
const blocks = parseCssVarBlocks(css);
const dark = blocks[':root'];
const light = { ...dark, ...blocks[':root.light'] };
const outDir = path.join(root, 'test/fixtures/theme');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'default-dark.vars.json'), JSON.stringify(dark, null, 2) + '\n');
fs.writeFileSync(path.join(outDir, 'default-light.vars.json'), JSON.stringify(light, null, 2) + '\n');
console.log(`dark: ${Object.keys(dark).length} vars, light: ${Object.keys(light).length} vars`);
```

- [ ] **Step 6: Run it**

Run: `pnpm tsx scripts/theme/extract-css-vars.ts`
Expected: `dark: 146 vars, light: 146 vars`. Open `test/fixtures/theme/default-dark.vars.json` and check `"--color-surface": "#141416"` and `"--chat-user-shadow": "0 1px 0 0 rgba(255, 255, 255, 0.03)"`.

- [ ] **Step 7: Commit**

```bash
git add src/shared/theme/cssVarParser.ts scripts/theme/extract-css-vars.ts test/shared/theme/cssVarParser.test.ts test/fixtures/theme
git commit -m "feat(theme): snapshot today's dark and light CSS variables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Color math

**Files:**
- Create: `src/shared/theme/color.ts`
- Test: `test/shared/theme/color.test.ts`

**Interfaces:**
- Produces:
  - `interface Rgba { r: number; g: number; b: number; a: number }` (channels 0 to 255, alpha 0 to 1)
  - `WHITE: Rgba`, `BLACK: Rgba`
  - `parseColor(input: string): Rgba | null` accepts `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)`
  - `formatColor(c: Rgba): string`
  - `mix(a: Rgba, b: Rgba, t: number): Rgba` (t may be negative to move away from `b`; channels clamp)
  - `withAlpha(c: Rgba, alpha: number): Rgba`
  - `relativeLuminance(c: Rgba): number`, `contrastRatio(a: Rgba, b: Rgba): number`
  - `isDarkColor(c: Rgba): boolean` (true when white text contrasts more than black)
  - `readableOn(c: Rgba): Rgba` (WHITE or BLACK)

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/color.test.ts
import { describe, expect, it } from 'vitest';

import {
  BLACK,
  formatColor,
  isDarkColor,
  mix,
  parseColor,
  readableOn,
  WHITE,
  withAlpha,
} from '../../../src/shared/theme/color';

describe('color', () => {
  it('parses hex forms', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#141416')).toEqual({ r: 20, g: 20, b: 22, a: 1 });
    expect(parseColor('#3994bcb3')).toEqual({ r: 57, g: 148, b: 188, a: 179 / 255 });
    expect(parseColor('#F8F8F2')).toEqual({ r: 248, g: 248, b: 242, a: 1 });
  });

  it('parses rgb and rgba', () => {
    expect(parseColor('rgba(255, 255, 255, 0.05)')).toEqual({ r: 255, g: 255, b: 255, a: 0.05 });
    expect(parseColor('rgb(1,2,3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 });
  });

  it('rejects junk', () => {
    expect(parseColor('#GG0000')).toBeNull();
    expect(parseColor('red')).toBeNull();
    expect(parseColor('rgba(1, 2)')).toBeNull();
  });

  it('formats opaque as hex and translucent as rgba', () => {
    expect(formatColor({ r: 20, g: 20, b: 22, a: 1 })).toBe('#141416');
    expect(formatColor({ r: 255, g: 255, b: 255, a: 0.05 })).toBe('rgba(255, 255, 255, 0.05)');
    expect(formatColor({ r: 57, g: 148, b: 188, a: 179 / 255 })).toBe('rgba(57, 148, 188, 0.702)');
  });

  it('round-trips the snapshot formats', () => {
    for (const s of ['#141416', 'rgba(255, 255, 255, 0.1)', 'rgba(202, 138, 4, 0.7)']) {
      expect(formatColor(parseColor(s)!)).toBe(s);
    }
  });

  it('mixes, extrapolates and clamps', () => {
    expect(formatColor(mix(BLACK, WHITE, 0.5))).toBe('#808080');
    expect(formatColor(mix(parseColor('#101010')!, WHITE, -0.5))).toBe('#000000');
  });

  it('sets alpha', () => {
    expect(formatColor(withAlpha(WHITE, 0.08))).toBe('rgba(255, 255, 255, 0.08)');
  });

  it('classifies dark and light backgrounds', () => {
    expect(isDarkColor(parseColor('#141416')!)).toBe(true);
    expect(isDarkColor(parseColor('#f9f9f7')!)).toBe(false);
    expect(readableOn(parseColor('#dc2626')!)).toEqual(WHITE);
    expect(readableOn(parseColor('#facc15')!)).toEqual(BLACK);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/color.test.ts`
Expected: FAIL, cannot resolve `color`.

- [ ] **Step 3: Implement**

```ts
// src/shared/theme/color.ts
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
export const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

const HEX_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_RE =
  /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d*\.?\d+)\s*)?\)$/i;

export function parseColor(input: string): Rgba | null {
  const s = input.trim();
  const hex = HEX_RE.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = h.split('').map((ch) => ch + ch).join('');
    const n = (i: number): number => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const rgb = RGB_RE.exec(s);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
    const a = rgb[4] === undefined ? 1 : Number(rgb[4]);
    if ([r, g, b].some((v) => v > 255) || a > 1) return null;
    return { r, g, b, a };
  }
  return null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const hex2 = (v: number): string => Math.round(v).toString(16).padStart(2, '0');

export function formatColor(c: Rgba): string {
  if (c.a >= 1) return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  const a = Number(c.a.toFixed(3));
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
}

export function mix(a: Rgba, b: Rgba, t: number): Rgba {
  const ch = (x: number, y: number): number => clamp(Math.round(x + (y - x) * t), 0, 255);
  return { r: ch(a.r, b.r), g: ch(a.g, b.g), b: ch(a.b, b.b), a: clamp(a.a + (b.a - a.a) * t, 0, 1) };
}

export function withAlpha(c: Rgba, alpha: number): Rgba {
  return { ...c, a: clamp(alpha, 0, 1) };
}

export function relativeLuminance(c: Rgba): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export function contrastRatio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function isDarkColor(c: Rgba): boolean {
  return contrastRatio(c, WHITE) > contrastRatio(c, BLACK);
}

export function readableOn(c: Rgba): Rgba {
  return isDarkColor(c) ? WHITE : BLACK;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/color.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/theme/color.ts test/shared/theme/color.test.ts
git commit -m "feat(theme): color parsing, formatting and mixing

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Theme types and palette fallbacks

**Files:**
- Create: `src/shared/theme/types.ts`
- Create: `src/shared/theme/palette.ts`
- Test: `test/shared/theme/palette.test.ts`

**Interfaces:**
- Consumes: `Rgba`, `parseColor`, `mix` from Task 2.
- Produces:
  - `PALETTE_SLOTS` (readonly tuple, order from Global Constraints), `type PaletteSlot`
  - `type PaletteInput = { background: string; foreground: string } & Partial<Record<PaletteSlot, string>>`
  - `type Palette = Record<PaletteSlot, Rgba>`
  - `interface ThemeFile { $schema?: string; version: 1; id: string; name: string; palette: PaletteInput; roles?: Record<string, string>; regions?: Record<string, Record<string, string>> }`
  - `interface ResolvedTheme { id: string; name: string; vars: Record<string, string>; isDarkBackground: boolean }`
  - `isPaletteSlot(key: string): key is PaletteSlot`
  - `resolvePalette(input: PaletteInput): Palette`

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/palette.test.ts
import { describe, expect, it } from 'vitest';

import { formatColor } from '../../../src/shared/theme/color';
import { resolvePalette } from '../../../src/shared/theme/palette';

const hexes = (p: ReturnType<typeof resolvePalette>): Record<string, string> =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k, formatColor(v)]));

describe('resolvePalette', () => {
  it('keeps every slot that is given', () => {
    const p = hexes(
      resolvePalette({
        background: '#282A36', foreground: '#F8F8F2', selection: '#44475A', currentLine: '#6272A4',
        comment: '#6272A4', red: '#FF5555', orange: '#FFB86C', yellow: '#F1FA8C', green: '#50FA7B',
        cyan: '#8BE9FD', blue: '#6272A4', purple: '#BD93F9', pink: '#FF79C6',
      })
    );
    expect(p.background).toBe('#282a36');
    expect(p.pink).toBe('#ff79c6');
  });

  it('applies fallback chains', () => {
    const p = hexes(resolvePalette({ background: '#000000', foreground: '#ffffff', cyan: '#00ffff', pink: '#ff00ff' }));
    expect(p.selection).toBe('#262626'); // background 15% toward foreground
    expect(p.currentLine).toBe(p.selection);
    expect(p.comment).toBe('#737373'); // foreground 55% toward background
    expect(p.blue).toBe('#00ffff'); // blue -> cyan
    expect(p.purple).toBe('#ff00ff'); // purple -> pink
    expect(p.orange).toBe('#eab308'); // orange -> yellow -> built-in yellow
    expect(p.red).toBe('#ef4444'); // built-in
  });

  it('treats invalid values as missing', () => {
    const p = hexes(resolvePalette({ background: '#000000', foreground: '#ffffff', red: 'nope' }));
    expect(p.red).toBe('#ef4444');
  });

  it('falls back to Default Dark background and foreground when the required ones are invalid', () => {
    const p = hexes(resolvePalette({ background: 'x', foreground: 'y' }));
    expect(p.background).toBe('#141416');
    expect(p.foreground).toBe('#fafafa');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/palette.test.ts`
Expected: FAIL, cannot resolve `palette`.

- [ ] **Step 3: Implement types**

```ts
// src/shared/theme/types.ts
export const PALETTE_SLOTS = [
  'background', 'foreground', 'selection', 'currentLine', 'comment',
  'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink',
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
}
```

- [ ] **Step 4: Implement palette**

```ts
// src/shared/theme/palette.ts
import { mix, parseColor, type Rgba } from './color';
import { PALETTE_SLOTS, type PaletteInput, type PaletteSlot } from './types';

export type Palette = Record<PaletteSlot, Rgba>;

const BUILTIN: Record<'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'blue' | 'purple' | 'pink', string> = {
  red: '#ef4444', orange: '#f97316', yellow: '#eab308', green: '#22c55e',
  cyan: '#06b6d4', blue: '#3b82f6', purple: '#8b5cf6', pink: '#ec4899',
};

export function isPaletteSlot(key: string): key is PaletteSlot {
  return (PALETTE_SLOTS as readonly string[]).includes(key);
}

export function resolvePalette(input: PaletteInput): Palette {
  const given = (slot: PaletteSlot): Rgba | null => {
    const v = input[slot];
    return typeof v === 'string' ? parseColor(v) : null;
  };
  const first = (...options: (Rgba | null)[]): Rgba => options.find((o): o is Rgba => o !== null)!;
  const builtin = (slot: keyof typeof BUILTIN): Rgba => parseColor(BUILTIN[slot])!;

  const background = given('background') ?? parseColor('#141416')!;
  const foreground = given('foreground') ?? parseColor('#fafafa')!;
  const selection = given('selection') ?? mix(background, foreground, 0.15);
  const yellow = first(given('yellow'), builtin('yellow'));

  return {
    background,
    foreground,
    selection,
    currentLine: given('currentLine') ?? selection,
    comment: given('comment') ?? mix(foreground, background, 0.55),
    red: first(given('red'), builtin('red')),
    orange: first(given('orange'), yellow),
    yellow,
    green: first(given('green'), builtin('green')),
    cyan: first(given('cyan'), given('blue'), builtin('cyan')),
    blue: first(given('blue'), given('cyan'), builtin('blue')),
    purple: first(given('purple'), given('pink'), builtin('purple')),
    pink: first(given('pink'), given('purple'), builtin('pink')),
  };
}
```

Note: `orange` falls back to the palette's `yellow`, which itself falls back to the built-in yellow, matching the spec ("`yellow`, then built-in").

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/palette.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/theme/types.ts src/shared/theme/palette.ts test/shared/theme/palette.test.ts
git commit -m "feat(theme): theme types and palette fallbacks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Role derivation

**Files:**
- Create: `src/shared/theme/roles.ts`
- Test: `test/shared/theme/roles.test.ts`

**Interfaces:**
- Consumes: `Palette`, `resolvePalette`, `isPaletteSlot` (Task 3); color helpers (Task 2).
- Produces:
  - `ROLE_KEYS` (readonly tuple below), `type RoleKey`, `type Roles = Record<RoleKey, Rgba>`
  - `isRoleKey(key: string): key is RoleKey`
  - `deriveRoles(palette: Palette, explicit: Partial<Record<RoleKey, string>>): Roles`
  - An explicit value may be a palette slot name, another role key, or a color string. Invalid values and reference cycles fall back to the role's default.

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/roles.test.ts
import { describe, expect, it } from 'vitest';

import { formatColor } from '../../../src/shared/theme/color';
import { resolvePalette } from '../../../src/shared/theme/palette';
import { deriveRoles, ROLE_KEYS } from '../../../src/shared/theme/roles';

const palette = resolvePalette({
  background: '#282A36', foreground: '#F8F8F2', comment: '#6272A4',
  red: '#FF5555', orange: '#FFB86C', yellow: '#F1FA8C', green: '#50FA7B',
  cyan: '#8BE9FD', purple: '#BD93F9', pink: '#FF79C6',
});
const hex = (roles: ReturnType<typeof deriveRoles>, k: (typeof ROLE_KEYS)[number]): string =>
  formatColor(roles[k]);

describe('deriveRoles', () => {
  it('derives every role key', () => {
    const roles = deriveRoles(palette, {});
    for (const k of ROLE_KEYS) expect(roles[k], k).toBeDefined();
  });

  it('maps syntax and status roles to palette slots', () => {
    const roles = deriveRoles(palette, {});
    expect(hex(roles, 'syntax.keyword')).toBe('#ff79c6');
    expect(hex(roles, 'syntax.string')).toBe('#f1fa8c');
    expect(hex(roles, 'syntax.comment')).toBe('#6272a4');
    expect(hex(roles, 'error')).toBe('#ff5555');
    expect(hex(roles, 'accent')).toBe('#bd93f9');
    expect(hex(roles, 'ansi.magenta')).toBe('#bd93f9');
  });

  it('derives borders as translucent foreground', () => {
    const roles = deriveRoles(palette, {});
    expect(hex(roles, 'border.emphasis')).toBe('rgba(248, 248, 242, 0.1)');
  });

  it('accepts explicit hex, slot names and role references', () => {
    const roles = deriveRoles(palette, {
      'surface.raised': '#2F3241',
      'syntax.keyword': 'cyan',
      'composer.accent': 'error',
    });
    expect(hex(roles, 'surface.raised')).toBe('#2f3241');
    expect(hex(roles, 'user.bg')).toBe('#2f3241'); // user.bg follows surface.raised
    expect(hex(roles, 'syntax.keyword')).toBe('#8be9fd');
    expect(hex(roles, 'composer.accent')).toBe('#ff5555');
  });

  it('falls back to the default on invalid values and cycles', () => {
    const base = deriveRoles(palette, {});
    const roles = deriveRoles(palette, { accent: 'link', link: 'accent', error: 'nope' });
    expect(hex(roles, 'error')).toBe(hex(base, 'error'));
    // accent -> link -> accent: the role that closes the cycle (link) uses its default,
    // and accent follows link.
    expect(hex(roles, 'link')).toBe(hex(base, 'link'));
    expect(hex(roles, 'accent')).toBe(hex(base, 'link'));
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/roles.test.ts`
Expected: FAIL, cannot resolve `roles`.

- [ ] **Step 3: Implement**

```ts
// src/shared/theme/roles.ts
import { isDarkColor, mix, parseColor, type Rgba, WHITE, withAlpha } from './color';
import { isPaletteSlot, type Palette } from './palette';

export const ROLE_KEYS = [
  'surface.base', 'surface.raised', 'surface.overlay', 'surface.sidebar',
  'text.primary', 'text.secondary', 'text.muted',
  'border.subtle', 'border.default', 'border.emphasis',
  'accent', 'link', 'error', 'warning', 'success', 'info', 'highlight',
  'code.bg', 'card.bg', 'user.bg', 'user.text', 'user.border', 'composer.accent',
  'syntax.keyword', 'syntax.string', 'syntax.number', 'syntax.function', 'syntax.type',
  'syntax.comment', 'syntax.variable', 'syntax.operator', 'syntax.punctuation',
  'diff.added', 'diff.removed',
  'ansi.black', 'ansi.red', 'ansi.green', 'ansi.yellow',
  'ansi.blue', 'ansi.magenta', 'ansi.cyan', 'ansi.white',
  'ansi.brightBlack', 'ansi.brightRed', 'ansi.brightGreen', 'ansi.brightYellow',
  'ansi.brightBlue', 'ansi.brightMagenta', 'ansi.brightCyan', 'ansi.brightWhite',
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

const DEFAULTS: Record<RoleKey, (c: Ctx) => Rgba> = {
  'surface.base': ({ p }) => p.background,
  'surface.raised': ({ r }) => mix(r('surface.base'), r('text.primary'), 0.08),
  'surface.overlay': ({ r }) => r('surface.raised'),
  'surface.sidebar': ({ r }) => mix(r('surface.base'), r('text.primary'), -0.02),
  'text.primary': ({ p }) => p.foreground,
  'text.secondary': ({ r }) => mix(r('text.primary'), r('surface.base'), 0.35),
  'text.muted': ({ r }) => mix(r('text.primary'), r('surface.base'), 0.55),
  'border.subtle': ({ r }) => withAlpha(r('text.primary'), 0.05),
  'border.default': ({ r }) => withAlpha(r('text.primary'), 0.05),
  'border.emphasis': ({ r }) => withAlpha(r('text.primary'), 0.1),
  accent: ({ p }) => p.purple,
  link: ({ p }) => p.blue,
  error: ({ p }) => p.red,
  warning: ({ p }) => p.orange,
  success: ({ p }) => p.green,
  info: ({ p }) => p.blue,
  highlight: ({ p }) => p.yellow,
  'code.bg': ({ r }) => mix(r('surface.base'), r('text.primary'), 0.03),
  'card.bg': ({ r }) => mix(r('surface.base'), r('text.primary'), -0.01),
  'user.bg': ({ r }) => r('surface.raised'),
  'user.text': ({ r }) => r('text.secondary'),
  'user.border': ({ r }) => withAlpha(r('text.primary'), 0.08),
  'composer.accent': ({ r }) => r('accent'),
  'syntax.keyword': ({ p }) => p.pink,
  'syntax.string': ({ p }) => p.yellow,
  'syntax.number': ({ p }) => p.orange,
  'syntax.function': ({ p }) => p.green,
  'syntax.type': ({ p }) => p.cyan,
  'syntax.comment': ({ p }) => p.comment,
  'syntax.variable': ({ r }) => r('text.primary'),
  'syntax.operator': ({ p }) => p.pink,
  'syntax.punctuation': ({ r }) => r('text.primary'),
  'diff.added': ({ p }) => p.green,
  'diff.removed': ({ p }) => p.red,
  'ansi.black': ({ p }) => mix(darker(p), lighter(p), 0.1),
  'ansi.red': ({ p }) => p.red,
  'ansi.green': ({ p }) => p.green,
  'ansi.yellow': ({ p }) => p.yellow,
  'ansi.blue': ({ p }) => p.blue,
  'ansi.magenta': ({ p }) => p.purple,
  'ansi.cyan': ({ p }) => p.cyan,
  'ansi.white': ({ p }) => mix(lighter(p), darker(p), 0.15),
  'ansi.brightBlack': ({ p }) => mix(darker(p), lighter(p), 0.4),
  'ansi.brightRed': ({ r }) => bright(r('ansi.red')),
  'ansi.brightGreen': ({ r }) => bright(r('ansi.green')),
  'ansi.brightYellow': ({ r }) => bright(r('ansi.yellow')),
  'ansi.brightBlue': ({ r }) => bright(r('ansi.blue')),
  'ansi.brightMagenta': ({ r }) => bright(r('ansi.magenta')),
  'ansi.brightCyan': ({ r }) => bright(r('ansi.cyan')),
  'ansi.brightWhite': ({ p }) => lighter(p),
};

export function deriveRoles(palette: Palette, explicit: Partial<Record<RoleKey, string>>): Roles {
  const cache = new Map<RoleKey, Rgba>();
  const resolving = new Set<RoleKey>();

  const fromDefault = (k: RoleKey): Rgba => DEFAULTS[k]({ p: palette, r: get });

  function fromExplicit(k: RoleKey, value: string): Rgba | null {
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
    const result = (value !== undefined ? fromExplicit(k, value) : null) ?? fromDefault(k);
    resolving.delete(k);
    cache.set(k, result);
    return result;
  }

  return Object.fromEntries(ROLE_KEYS.map((k) => [k, get(k)])) as Roles;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/roles.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/theme/roles.ts test/shared/theme/roles.test.ts
git commit -m "feat(theme): derive semantic roles from the palette

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: CSS variable map and theme resolution

**Files:**
- Create: `src/shared/theme/cssVarMap.ts`
- Create: `src/shared/theme/resolve.ts`
- Test: `test/shared/theme/resolve.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 4.
- Produces:
  - `CSS_VARS: Record<string, (r: Roles, p: Palette) => string>` covering all 146 snapshot variables plus 16 new `--ansi-*` variables
  - `resolveTheme(theme: ThemeFile): ResolvedTheme`. Pins (`roles` keys starting with `--`) are applied last, verbatim.
  - `buildThemeCss(resolved: ResolvedTheme): string` returns `:root:root {\n  --a: v;\n  ...\n}\n` with variables sorted by name.

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/resolve.test.ts
import { describe, expect, it } from 'vitest';

import darkSnapshot from '../../fixtures/theme/default-dark.vars.json';
import { CSS_VARS } from '../../../src/shared/theme/cssVarMap';
import { buildThemeCss, resolveTheme } from '../../../src/shared/theme/resolve';
import type { ThemeFile } from '../../../src/shared/theme/types';

const dracula: ThemeFile = {
  version: 1,
  id: 'dracula-test',
  name: 'Dracula test',
  palette: { background: '#282A36', foreground: '#F8F8F2', pink: '#FF79C6' },
};

describe('CSS_VARS', () => {
  it('maps every variable that exists in index.css today', () => {
    const missing = Object.keys(darkSnapshot).filter((k) => !(k in CSS_VARS));
    expect(missing).toEqual([]);
  });

  it('adds the 16 ANSI variables', () => {
    expect(Object.keys(CSS_VARS).filter((k) => k.startsWith('--ansi-'))).toHaveLength(16);
  });
});

describe('resolveTheme', () => {
  it('produces a value for every mapped variable', () => {
    const resolved = resolveTheme(dracula);
    expect(Object.keys(resolved.vars).sort()).toEqual(Object.keys(CSS_VARS).sort());
    expect(resolved.vars['--color-surface']).toBe('#282a36');
    expect(resolved.vars['--syntax-keyword']).toBe('#ff79c6');
    expect(resolved.isDarkBackground).toBe(true);
  });

  it('applies role overrides and pins, pins last', () => {
    const resolved = resolveTheme({
      ...dracula,
      roles: { 'surface.base': '#000000', '--prose-body': '#123456', '--not-mapped': '1px' },
    });
    expect(resolved.vars['--color-surface']).toBe('#000000');
    expect(resolved.vars['--prose-body']).toBe('#123456');
    expect(resolved.vars['--not-mapped']).toBe('1px');
  });

  it('detects light backgrounds', () => {
    expect(resolveTheme({ ...dracula, palette: { background: '#f9f9f7', foreground: '#1c1b19' } }).isDarkBackground).toBe(false);
  });
});

describe('buildThemeCss', () => {
  it('emits one :root:root block with sorted variables', () => {
    const css = buildThemeCss({ id: 'x', name: 'x', isDarkBackground: true, vars: { '--b': '2', '--a': '1' } });
    expect(css).toBe(':root:root {\n  --a: 1;\n  --b: 2;\n}\n');
  });
});
```

Check that `tsconfig.json` `include` covers `test/` and that `resolveJsonModule` is on (it is, `tsconfig.json:11`). If `pnpm typecheck` complains the fixture JSON is outside `include`, import it with `fs.readFileSync` + `JSON.parse` instead.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/resolve.test.ts`
Expected: FAIL, cannot resolve `cssVarMap`.

- [ ] **Step 3: Implement the variable map**

Each entry gives today's variable a sensible derivation. Exact reproduction of today's values is Task 6's job (pins), not this table's.

```ts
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

export const CSS_VARS: Record<string, VarFn> = {
  // Surfaces, borders, text
  '--color-surface': (r) => c(r['surface.base']),
  '--color-surface-raised': (r) => c(r['surface.raised']),
  '--color-surface-overlay': (r) => c(r['surface.overlay']),
  '--color-surface-sidebar': (r) => c(r['surface.sidebar']),
  '--color-border': (r) => c(r['border.default']),
  '--color-border-subtle': (r) => c(r['border.subtle']),
  '--color-border-emphasis': (r) => c(r['border.emphasis']),
  '--color-text': (r) => c(r['text.primary']),
  '--color-text-secondary': (r) => c(r['text.secondary']),
  '--color-text-muted': (r) => c(r['text.muted']),

  // Scrollbar
  '--scrollbar-thumb': (r) => a(r['text.primary'], 0.15),
  '--scrollbar-thumb-hover': (r) => a(r['text.primary'], 0.25),
  '--scrollbar-thumb-active': (r) => a(r['text.primary'], 0.35),

  // Search highlight
  '--highlight-bg': (r) => a(r.highlight, 0.7),
  '--highlight-bg-inactive': (r) => a(mix(r.highlight, r['surface.base'], 0.5), 0.5),
  '--highlight-text': (r) => c(r['text.primary']),
  '--highlight-text-inactive': (r) => c(r['text.primary']),
  '--highlight-ring': (r) => c(r.highlight),

  // Your messages
  '--chat-user-bg': (r) => c(r['user.bg']),
  '--chat-user-text': (r) => c(r['user.text']),
  '--chat-user-border': (r) => c(r['user.border']),
  '--chat-user-shadow': (r) => `0 1px 0 0 ${a(r['text.primary'], 0.03)}`,
  '--chat-user-tag-bg': (r) => a(r['text.primary'], 0.08),
  '--chat-user-tag-text': (r) => soft(r, 0.1),
  '--chat-user-tag-border': (r) => a(r['text.primary'], 0.12),

  // Tool items
  '--tool-item-name': (r) => soft(r, 0.1),
  '--tool-item-summary': (r) => c(r['text.secondary']),
  '--tool-item-muted': (r) => c(r['text.muted']),
  '--tool-item-hover-bg': (r) => a(r['surface.raised'], 0.5),
  '--item-accent-output': (r) => c(r['text.secondary']),
  '--item-accent-thinking': (_r, p) => c(p.purple),
  '--item-accent-bash': (_r, p) => c(p.green),
  '--item-accent-file': (_r, p) => c(p.blue),
  '--item-accent-search': (_r, p) => c(p.cyan),
  '--item-accent-web': (_r, p) => c(p.pink),
  '--item-accent-agent': (_r, p) => c(p.orange),
  '--item-accent-mcp': (_r, p) => c(p.cyan),
  '--item-accent-skill': (_r, p) => c(p.yellow),
  '--item-accent-task': (_r, p) => c(p.green),

  // Composer
  '--composer-accent': (r) => c(r['composer.accent']),
  '--composer-accent-text': (r) => c(readableOn(r['composer.accent'])),

  // System and AI chrome
  '--chat-system-bg': (r) => a(r['surface.raised'], 0.5),
  '--chat-system-text': (r) => soft(r, 0.15),
  '--chat-ai-border': (r) => c(r['border.default']),
  '--chat-ai-icon': (r) => c(r['text.muted']),

  // Code
  '--code-bg': (r) => c(r['code.bg']),
  '--code-header-bg': (r) => c(r['code.bg']),
  '--code-border': (r) => c(r['border.emphasis']),
  '--code-line-number': (r) => soft(r, 0.65),
  '--code-filename': (r) => c(r.link),
  '--syntax-string': (r) => c(r['syntax.string']),
  '--syntax-comment': (r) => c(r['syntax.comment']),
  '--syntax-number': (r) => c(r['syntax.number']),
  '--syntax-keyword': (r) => c(r['syntax.keyword']),
  '--syntax-type': (r) => c(r['syntax.type']),
  '--syntax-operator': (r) => c(r['syntax.operator']),
  '--syntax-function': (r) => c(r['syntax.function']),
  '--inline-code-bg': (r) => a(r['text.primary'], 0.08),
  '--inline-code-text': (r) => soft(r, 0.1),

  // Diff
  '--diff-added-bg': (r) => a(r['diff.added'], 0.15),
  '--diff-added-text': (r) => c(r['diff.added']),
  '--diff-added-border': (r) => c(r['diff.added']),
  '--diff-removed-bg': (r) => a(r['diff.removed'], 0.15),
  '--diff-removed-text': (r) => c(r['diff.removed']),
  '--diff-removed-border': (r) => c(r['diff.removed']),

  // Prose
  '--prose-heading': (r) => c(r['text.primary']),
  '--prose-body': (r) => c(r['text.primary']),
  '--prose-muted': (r) => c(r['text.secondary']),
  '--prose-link': (r) => c(r.link),
  '--prose-code-bg': (_r, p) => a(p.orange, 0.1),
  '--prose-code-text': (_r, p) => c(p.orange),
  '--prose-code-border': (_r, p) => a(p.orange, 0.22),
  '--prose-pre-bg': (r) => c(r['code.bg']),
  '--prose-pre-text': (r) => soft(r, 0.25),
  '--prose-pre-border': (r) => c(r['border.emphasis']),
  '--prose-blockquote-border': (r) => c(r['border.emphasis']),
  '--prose-table-border': (r) => c(r['border.default']),
  '--prose-table-header-bg': (r) => c(r['surface.raised']),

  // Thinking
  '--thinking-bg': (_r, p) => a(p.purple, 0.12),
  '--thinking-border': (_r, p) => a(p.purple, 0.35),
  '--thinking-text': (_r, p) => c(p.purple),
  '--thinking-text-muted': (r, p) => m(p.purple, r['text.primary'], 0.5),
  '--thinking-content-border': (_r, p) => a(p.purple, 0.25),
  '--thinking-content-text': (r, p) => m(p.purple, r['text.primary'], 0.75),

  // Tool calls and results
  '--tool-call-bg': (_r, p) => a(p.orange, 0.12),
  '--tool-call-border': (_r, p) => a(p.orange, 0.35),
  '--tool-call-text': (_r, p) => c(p.yellow),
  '--tool-call-code-bg': (_r, p) => a(p.orange, 0.08),
  '--tool-call-content-border': (_r, p) => a(p.orange, 0.25),
  '--tool-result-success-bg': (r) => a(r.success, 0.12),
  '--tool-result-success-border': (r) => a(r.success, 0.35),
  '--tool-result-success-text': (r) => c(r.success),
  '--tool-result-error-bg': (r) => a(r.error, 0.12),
  '--tool-result-error-border': (r) => a(r.error, 0.35),
  '--tool-result-error-text': (r) => c(r.error),

  // Output blocks
  '--output-bg': (r) => a(r['surface.raised'], 0.3),
  '--output-border': (r) => c(r['border.emphasis']),
  '--output-text': (r) => soft(r, 0.1),
  '--output-content-border': (r) => c(r['border.default']),

  // Badges and tags
  '--badge-error-bg': (r) => c(r.error),
  '--badge-error-text': (r) => c(readableOn(r.error)),
  '--badge-warning-bg': (_r, p) => c(p.yellow),
  '--badge-warning-text': (_r, p) => c(readableOn(p.yellow)),
  '--badge-success-bg': (r) => c(r.success),
  '--badge-success-text': (r) => c(readableOn(r.success)),
  '--badge-info-bg': (r) => c(r.info),
  '--badge-info-text': (r) => c(readableOn(r.info)),
  '--badge-neutral-bg': (r) => m(r['surface.base'], r['text.primary'], 0.2),
  '--badge-neutral-text': (r) => soft(r, 0.1),
  '--tag-bg': (r) => c(r['surface.raised']),
  '--tag-text': (r) => c(r['text.secondary']),
  '--tag-border': (r) => c(r['border.default']),

  // Inline highlights
  '--skill-highlight-bg': (r) => a(r['text.primary'], 0.08),
  '--skill-highlight-text': (r) => soft(r, 0.1),
  '--path-highlight-bg': (r) => a(r['text.primary'], 0.08),
  '--path-highlight-text': (r) => soft(r, 0.1),

  // Interruptions, warnings, plan exit, error highlight
  '--interruption-bg': (r) => a(r.error, 0.15),
  '--interruption-border': (r) => c(r.error),
  '--interruption-text': (r) => m(r.error, r['text.primary'], 0.5),
  '--warning-bg': (r) => a(r.warning, 0.15),
  '--warning-border': (r) => a(r.warning, 0.4),
  '--warning-text': (r) => c(r.warning),
  '--plan-exit-bg': (r) => a(r.success, 0.05),
  '--plan-exit-header-bg': (r) => a(r.success, 0.1),
  '--plan-exit-border': (r) => a(r.success, 0.25),
  '--plan-exit-text': (r) => c(r.success),
  '--error-highlight-ring': (r) => c(r.error),
  '--error-highlight-bg': (r) => a(r.error, 0.2),

  // Keyboard keys
  '--kbd-bg': (r) => c(r['surface.raised']),
  '--kbd-border': (r) => c(r['border.emphasis']),
  '--kbd-text': (r) => soft(r, 0.15),

  // Cards
  '--card-bg': (r) => c(r['card.bg']),
  '--card-border': (r) => c(r['surface.raised']),
  '--card-header-bg': (r) => m(r['surface.base'], r['text.primary'], 0.03),
  '--card-header-hover': (r) => m(r['surface.base'], r['text.primary'], 0.05),
  '--card-icon-muted': (r) => soft(r, 0.65),
  '--card-text-light': (r) => soft(r, 0.15),
  '--card-text-lighter': (r) => soft(r, 0.1),
  '--card-separator': (r) => m(r['surface.base'], r['text.primary'], 0.18),

  // Context button
  '--context-btn-bg': (r) => a(r['text.primary'], 0.08),
  '--context-btn-bg-hover': (r) => a(r['text.primary'], 0.14),
  '--context-btn-active-bg': (r) => a(r.accent, 0.45),
  '--context-btn-active-text': (r) => c(r['text.primary']),

  // Skeletons
  '--skeleton-base': (r) => m(r['surface.base'], r['text.primary'], 0.08),
  '--skeleton-base-light': (r) => m(r['surface.base'], r['text.primary'], 0.11),
  '--skeleton-base-dim': (r) => a(mix(r['surface.base'], r['text.primary'], 0.08), 0.6),

  // Terminal (new)
  '--ansi-black': (r) => c(r['ansi.black']),
  '--ansi-red': (r) => c(r['ansi.red']),
  '--ansi-green': (r) => c(r['ansi.green']),
  '--ansi-yellow': (r) => c(r['ansi.yellow']),
  '--ansi-blue': (r) => c(r['ansi.blue']),
  '--ansi-magenta': (r) => c(r['ansi.magenta']),
  '--ansi-cyan': (r) => c(r['ansi.cyan']),
  '--ansi-white': (r) => c(r['ansi.white']),
  '--ansi-bright-black': (r) => c(r['ansi.brightBlack']),
  '--ansi-bright-red': (r) => c(r['ansi.brightRed']),
  '--ansi-bright-green': (r) => c(r['ansi.brightGreen']),
  '--ansi-bright-yellow': (r) => c(r['ansi.brightYellow']),
  '--ansi-bright-blue': (r) => c(r['ansi.brightBlue']),
  '--ansi-bright-magenta': (r) => c(r['ansi.brightMagenta']),
  '--ansi-bright-cyan': (r) => c(r['ansi.brightCyan']),
  '--ansi-bright-white': (r) => c(r['ansi.brightWhite']),
};
```

If the "maps every variable" test lists a missing name, the snapshot has a variable this table doesn't. Add an entry for it in the matching group using the same helpers, then rerun.

- [ ] **Step 4: Implement resolution**

```ts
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
    .sort()
    .map((name) => `  ${name}: ${resolved.vars[name]};`);
  return `:root:root {\n${lines.join('\n')}\n}\n`;
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/resolve.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/shared/theme/cssVarMap.ts src/shared/theme/resolve.ts test/shared/theme/resolve.test.ts
git commit -m "feat(theme): map every CSS variable to roles and resolve themes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Default Dark and Default Light built-ins

**Files:**
- Create: `src/shared/theme/builtins/default-dark.json`, `src/shared/theme/builtins/default-light.json`
- Create: `src/shared/theme/builtins/index.ts`
- Create: `scripts/theme/generate-default-pins.ts`
- Test: `test/shared/theme/builtins.test.ts`

**Interfaces:**
- Consumes: `resolveTheme` (Task 5), fixtures (Task 1).
- Produces:
  - `BUILTIN_THEMES: readonly ThemeFile[]` (Default Dark first)
  - `DEFAULT_THEME_ID = 'default-dark'`
  - `getBuiltinTheme(id: string): ThemeFile | undefined`
  - `resolveThemeById(id: string): ResolvedTheme`, falling back to Default Dark for unknown ids

- [ ] **Step 1: Write the failing test**

```ts
// test/shared/theme/builtins.test.ts
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import darkSnapshot from '../../fixtures/theme/default-dark.vars.json';
import lightSnapshot from '../../fixtures/theme/default-light.vars.json';
import {
  BUILTIN_THEMES,
  DEFAULT_THEME_ID,
  getBuiltinTheme,
  resolveThemeById,
} from '../../../src/shared/theme/builtins';
import { parseCssVarBlocks } from '../../../src/shared/theme/cssVarParser';
import { resolveTheme } from '../../../src/shared/theme/resolve';

const pick = (vars: Record<string, string>, keys: string[]): Record<string, string> =>
  Object.fromEntries(keys.map((k) => [k, vars[k]]));

describe('built-in themes', () => {
  it('lists Default Dark first, then Default Light', () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual(['default-dark', 'default-light']);
    expect(DEFAULT_THEME_ID).toBe('default-dark');
  });

  it('Default Dark reproduces today exactly', () => {
    const vars = resolveTheme(getBuiltinTheme('default-dark')!).vars;
    expect(pick(vars, Object.keys(darkSnapshot))).toEqual(darkSnapshot);
  });

  it('Default Light reproduces today exactly', () => {
    const vars = resolveTheme(getBuiltinTheme('default-light')!).vars;
    expect(pick(vars, Object.keys(lightSnapshot))).toEqual(lightSnapshot);
    expect(resolveTheme(getBuiltinTheme('default-light')!).isDarkBackground).toBe(false);
  });

  it('index.css :root still equals the Default Dark snapshot', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../../src/renderer/index.css'), 'utf8');
    expect(parseCssVarBlocks(css)[':root']).toEqual(darkSnapshot);
  });

  it('falls back to Default Dark for unknown ids', () => {
    expect(resolveThemeById('nope').id).toBe('default-dark');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/builtins.test.ts`
Expected: FAIL, cannot resolve `builtins`.

- [ ] **Step 3: Write the two base theme files (no pins yet)**

```json
// src/shared/theme/builtins/default-dark.json
{
  "$schema": "claude-devtools-theme/v1",
  "version": 1,
  "id": "default-dark",
  "name": "Default Dark",
  "palette": {
    "background": "#141416",
    "foreground": "#fafafa",
    "selection": "#27272a",
    "comment": "#808080",
    "red": "#f87171",
    "orange": "#fb923c",
    "yellow": "#facc15",
    "green": "#4ade80",
    "cyan": "#22d3ee",
    "blue": "#60a5fa",
    "purple": "#a78bfa",
    "pink": "#f472b6"
  },
  "roles": {}
}
```

```json
// src/shared/theme/builtins/default-light.json
{
  "$schema": "claude-devtools-theme/v1",
  "version": 1,
  "id": "default-light",
  "name": "Default Light",
  "palette": {
    "background": "#f9f9f7",
    "foreground": "#1c1b19",
    "comment": "#6e7781",
    "red": "#991b1b",
    "orange": "#c2410c",
    "yellow": "#a16207",
    "green": "#15803d",
    "cyan": "#0e7490",
    "blue": "#2563eb",
    "purple": "#7c3aed",
    "pink": "#be185d"
  },
  "roles": {}
}
```

(JSON has no comments. The `// path` lines above are labels for this plan only.)

- [ ] **Step 4: Write the built-ins index**

```ts
// src/shared/theme/builtins/index.ts
import defaultDark from './default-dark.json';
import defaultLight from './default-light.json';
import { resolveTheme } from '../resolve';
import type { ResolvedTheme, ThemeFile } from '../types';

export const DEFAULT_THEME_ID = 'default-dark';

export const BUILTIN_THEMES: readonly ThemeFile[] = [
  defaultDark as unknown as ThemeFile,
  defaultLight as unknown as ThemeFile,
];

export function getBuiltinTheme(id: string): ThemeFile | undefined {
  return BUILTIN_THEMES.find((t) => t.id === id);
}

export function resolveThemeById(id: string): ResolvedTheme {
  return resolveTheme(getBuiltinTheme(id) ?? getBuiltinTheme(DEFAULT_THEME_ID)!);
}
```

- [ ] **Step 5: Write the pin generator**

```ts
// scripts/theme/generate-default-pins.ts
// Pins every variable where derivation differs from today's snapshot, so the defaults are exact.
// Safe to rerun: existing pins are dropped and recomputed. Non-pin role overrides are kept.
import * as fs from 'fs';
import * as path from 'path';

import { resolveTheme } from '../../src/shared/theme/resolve';
import type { ThemeFile } from '../../src/shared/theme/types';

const root = path.resolve(__dirname, '../..');
const pairs = [
  ['src/shared/theme/builtins/default-dark.json', 'test/fixtures/theme/default-dark.vars.json'],
  ['src/shared/theme/builtins/default-light.json', 'test/fixtures/theme/default-light.vars.json'],
] as const;

for (const [themePath, snapshotPath] of pairs) {
  const theme = JSON.parse(fs.readFileSync(path.join(root, themePath), 'utf8')) as ThemeFile;
  const snapshot = JSON.parse(fs.readFileSync(path.join(root, snapshotPath), 'utf8')) as Record<string, string>;
  const roles = Object.fromEntries(Object.entries(theme.roles ?? {}).filter(([k]) => !k.startsWith('--')));
  const derived = resolveTheme({ ...theme, roles }).vars;
  const pins = Object.fromEntries(
    Object.keys(snapshot)
      .sort()
      .filter((k) => derived[k] !== snapshot[k])
      .map((k) => [k, snapshot[k]])
  );
  theme.roles = { ...roles, ...pins };
  fs.writeFileSync(path.join(root, themePath), JSON.stringify(theme, null, 2) + '\n');
  console.log(`${theme.id}: ${Object.keys(pins).length} pinned of ${Object.keys(snapshot).length}`);
}
```

- [ ] **Step 6: Generate the pins**

Run: `pnpm tsx scripts/theme/generate-default-pins.ts`
Expected: two lines like `default-dark: N pinned of 146`. Any N is correct. N only says how far today's hand-picked look is from pure derivation.

- [ ] **Step 7: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme/builtins.test.ts`
Expected: PASS, all five tests.

- [ ] **Step 8: Commit**

```bash
git add src/shared/theme/builtins scripts/theme/generate-default-pins.ts test/shared/theme/builtins.test.ts
git commit -m "feat(theme): Default Dark and Default Light built-ins reproduce today exactly

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Config: `appearance.themeId` replaces `general.theme`

**Files:**
- Modify: `src/main/services/infrastructure/ConfigManager.ts` (`GeneralConfig` :178-188, `AppConfig` :226-233, `DEFAULT_CONFIG` :256-265, `mergeWithDefaults` :444-480)
- Modify: `src/shared/types/notifications.ts` (`AppConfig` :233, `general.theme` :259-260)
- Modify: `src/main/ipc/configValidation.ts` (`ConfigUpdateValidationResult` :31, `VALID_SECTIONS` :39, general `allowedKeys` :208-217, `theme` case :239-244, top-level switch :474-500)
- Modify: `test/main/ipc/configValidation.test.ts` (:7-21)
- Modify: `test/mocks/electronAPI.ts` (:151)
- Modify: `src/renderer/components/settings/hooks/useSettingsHandlers.ts` (:303 reset defaults)

**Interfaces:**
- Produces (main): `interface AppearanceConfig { themeId: string }`, `AppConfig.appearance: AppearanceConfig`, default `{ themeId: 'default-dark' }`.
- Produces (shared): `AppConfig.appearance?: { themeId: string }` (optional, so renderer code and mocks degrade safely).
- Produces: `validateConfigUpdatePayload('appearance', { themeId })` accepts ids matching `/^[a-z0-9][a-z0-9-]{0,63}$/`.

- [ ] **Step 1: Write the failing tests**

Replace the first test in `test/main/ipc/configValidation.test.ts` (lines 7-21) and add the appearance tests below it:

```ts
  it('accepts valid general updates', () => {
    const result = validateConfigUpdatePayload('general', { launchAtLogin: true });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.section).toBe('general');
      expect(result.data).toEqual({ launchAtLogin: true });
    }
  });

  it('rejects the removed general.theme key', () => {
    const result = validateConfigUpdatePayload('general', { theme: 'dark' });
    expect(result.valid).toBe(false);
  });

  it('accepts appearance.themeId', () => {
    const result = validateConfigUpdatePayload('appearance', { themeId: 'dracula-classic' });
    expect(result).toEqual({ valid: true, section: 'appearance', data: { themeId: 'dracula-classic' } });
  });

  it('rejects bad appearance updates', () => {
    expect(validateConfigUpdatePayload('appearance', { themeId: '' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { themeId: 'Bad Id' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { themeId: 3 }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { other: 'x' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', null).valid).toBe(false);
  });
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/main/ipc/configValidation.test.ts`
Expected: the three new tests FAIL (`appearance` is not a valid section, `theme` still accepted).

- [ ] **Step 3: Update `ConfigManager.ts`**

- In `GeneralConfig`, delete the `theme: 'dark' | 'light' | 'system';` line.
- Above `AppConfig`, add:

```ts
export interface AppearanceConfig {
  /** Id of the active theme (built-in or custom) */
  themeId: string;
}
```

- In `AppConfig`, add `appearance: AppearanceConfig;` after `general`.
- In `DEFAULT_CONFIG.general`, delete `theme: 'system',`. After the `general` block add:

```ts
  appearance: {
    themeId: 'default-dark',
  },
```

- In `mergeWithDefaults`, after `mergedGeneral` is built, drop the stale key from older config files, and add the section to the returned object:

```ts
    delete (mergedGeneral as unknown as Record<string, unknown>).theme;
```

```ts
      appearance: { ...DEFAULT_CONFIG.appearance, ...(loaded.appearance ?? {}) },
```

- [ ] **Step 4: Update `src/shared/types/notifications.ts`**

- Delete the `theme` line and its doc comment from the inline `general` type (:259-260).
- Add to `AppConfig`, after `general`:

```ts
  /** Appearance settings */
  appearance?: {
    /** Id of the active theme (built-in or custom) */
    themeId: string;
  };
```

- [ ] **Step 5: Update `configValidation.ts`**

- Add `| ValidationSuccess<'appearance'>` to `ConfigUpdateValidationResult`.
- Add `'appearance'` to `VALID_SECTIONS`, and to the error message string listing valid sections.
- Remove `'theme'` from the general `allowedKeys` list and delete the `case 'theme':` block.
- Add, next to the other section validators:

```ts
const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

function validateAppearanceSection(data: unknown): ValidationSuccess<'appearance'> | ValidationFailure {
  if (!isPlainObject(data)) {
    return { valid: false, error: 'appearance update must be an object' };
  }
  const result: Partial<AppConfig['appearance']> = {};
  for (const [key, value] of Object.entries(data)) {
    switch (key) {
      case 'themeId':
        if (typeof value !== 'string' || !THEME_ID_RE.test(value)) {
          return { valid: false, error: 'appearance.themeId must be a lowercase id (a-z, 0-9, -)' };
        }
        result.themeId = value;
        break;
      default:
        return { valid: false, error: `Unsupported appearance key: ${key}` };
    }
  }
  return { valid: true, section: 'appearance', data: result };
}
```

- In the top-level switch add `case 'appearance': return validateAppearanceSection(data);`.

- [ ] **Step 6: Update mocks and the settings reset defaults**

- `test/mocks/electronAPI.ts:151`: delete `theme: 'dark',` and add `appearance: { themeId: 'default-dark' },` after the `general` block.
- `useSettingsHandlers.ts:303`: delete `theme: 'dark',` and add `appearance: { themeId: 'default-dark' },` after the `general` block.

- [ ] **Step 7: Run the tests and typecheck**

Run: `pnpm vitest run test/main/ipc/configValidation.test.ts && pnpm typecheck`
Expected: tests PASS. Typecheck errors are expected only in `useTheme.ts`, `useSettingsConfig.ts` and `GeneralSection.tsx` (fixed in Task 8). Any other error means a reader of `general.theme` was missed. Find it with `grep -rn "general?\?\.theme" src test`. If typecheck says `'appearance'` is not assignable to a section type in `src/shared/types/api.ts` or `src/renderer/api/httpClient.ts`, add `'appearance'` to that union.

- [ ] **Step 8: Commit**

```bash
git add src/main src/shared/types/notifications.ts test/main/ipc/configValidation.test.ts test/mocks/electronAPI.ts src/renderer/components/settings/hooks/useSettingsHandlers.ts
git commit -m "feat(theme): appearance.themeId config replaces general.theme

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Apply themes in the renderer

**Files:**
- Create: `src/renderer/utils/applyTheme.ts`
- Rewrite: `src/renderer/hooks/useTheme.ts`
- Modify: `src/renderer/App.tsx` (:7, :14)
- Modify: `src/renderer/index.html` (:38-56)
- Modify: `src/renderer/index.css` (delete `:root.light` block :215-420; :547 and :581 selectors)
- Modify: `src/renderer/components/settings/hooks/useSettingsConfig.ts` (:30, :162)
- Modify: `src/renderer/components/settings/hooks/useSettingsHandlers.ts` (:32, :79-83)
- Modify: `src/renderer/components/settings/sections/GeneralSection.tsx` (:40-44, :52, :325-332)
- Test: `test/renderer/utils/applyTheme.test.ts`

**Interfaces:**
- Consumes: `buildThemeCss`, `resolveThemeById`, `BUILTIN_THEMES`, `DEFAULT_THEME_ID`.
- Produces:
  - `THEME_CSS_CACHE_KEY = 'claude-devtools-theme-css'`, `THEME_STYLE_ID = 'theme-vars'`
  - `applyThemeCss(css: string, isDarkBackground: boolean, doc?: Document): void` writes the style element, sets `data-appearance` (`dark`/`light`) and bumps `data-theme-rev` on `<html>`, and writes the cache
  - `useApplyTheme(): void` (call once in `App`)
  - `useTheme(): { themeId: string; isDark: boolean }`

- [ ] **Step 1: Write the failing test**

```ts
// test/renderer/utils/applyTheme.test.ts
import { beforeEach, describe, expect, it } from 'vitest';

import {
  applyThemeCss,
  THEME_CSS_CACHE_KEY,
  THEME_STYLE_ID,
} from '../../../src/renderer/utils/applyTheme';

describe('applyThemeCss', () => {
  beforeEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
    localStorage.clear();
  });

  it('creates one style element and reuses it', () => {
    applyThemeCss(':root:root { --a: 1; }', true);
    applyThemeCss(':root:root { --a: 2; }', true);
    const els = document.querySelectorAll(`#${THEME_STYLE_ID}`);
    expect(els).toHaveLength(1);
    expect(els[0].textContent).toBe(':root:root { --a: 2; }');
  });

  it('sets appearance and bumps the revision', () => {
    applyThemeCss('x', false);
    const rev1 = Number(document.documentElement.dataset.themeRev);
    expect(document.documentElement.dataset.appearance).toBe('light');
    applyThemeCss('x', true);
    expect(document.documentElement.dataset.appearance).toBe('dark');
    expect(Number(document.documentElement.dataset.themeRev)).toBe(rev1 + 1);
  });

  it('caches css and appearance for first paint', () => {
    applyThemeCss('css-text', true);
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      css: 'css-text',
      appearance: 'dark',
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/renderer/utils/applyTheme.test.ts`
Expected: FAIL, cannot resolve `applyTheme`.

- [ ] **Step 3: Implement `applyTheme.ts`**

```ts
// src/renderer/utils/applyTheme.ts
export const THEME_CSS_CACHE_KEY = 'claude-devtools-theme-css';
export const THEME_STYLE_ID = 'theme-vars';

let revision = 0;

export function applyThemeCss(css: string, isDarkBackground: boolean, doc: Document = document): void {
  let el = doc.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = doc.createElement('style');
    el.id = THEME_STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;

  const appearance = isDarkBackground ? 'dark' : 'light';
  const root = doc.documentElement;
  root.dataset.appearance = appearance;
  revision = Math.max(revision, Number(root.dataset.themeRev ?? 0)) + 1;
  root.dataset.themeRev = String(revision);

  try {
    localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify({ css, appearance }));
  } catch {
    // Storage full or unavailable: first paint falls back to index.css defaults
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/renderer/utils/applyTheme.test.ts`
Expected: PASS.

- [ ] **Step 5: Rewrite `useTheme.ts`**

```ts
// src/renderer/hooks/useTheme.ts
import { useEffect, useMemo } from 'react';

import { useShallow } from 'zustand/react/shallow';

import { DEFAULT_THEME_ID, resolveThemeById } from '@shared/theme/builtins';
import { buildThemeCss } from '@shared/theme/resolve';

import { useStore } from '../store';
import { applyThemeCss } from '../utils/applyTheme';

const TRANSITION_MS = 250;

function useActiveThemeId(): string {
  return useStore((s) => s.appConfig?.appearance?.themeId ?? DEFAULT_THEME_ID);
}

/** Read the active theme. Safe to call anywhere. */
export function useTheme(): { themeId: string; isDark: boolean } {
  const themeId = useActiveThemeId();
  const isDark = useMemo(() => resolveThemeById(themeId).isDarkBackground, [themeId]);
  return { themeId, isDark };
}

/** Apply the active theme to the document. Call once, in App. */
export function useApplyTheme(): void {
  const { appConfig, fetchConfig } = useStore(
    useShallow((s) => ({ appConfig: s.appConfig, fetchConfig: s.fetchConfig }))
  );
  const themeId = useActiveThemeId();

  useEffect(() => {
    if (!appConfig) void fetchConfig();
  }, [appConfig, fetchConfig]);

  useEffect(() => {
    const resolved = resolveThemeById(themeId);
    document.body.classList.add('theme-transitioning');
    applyThemeCss(buildThemeCss(resolved), resolved.isDarkBackground);
    const timer = setTimeout(() => document.body.classList.remove('theme-transitioning'), TRANSITION_MS);
    return () => clearTimeout(timer);
  }, [themeId]);
}
```

Run `pnpm lint:fix` on the file afterwards.

- [ ] **Step 6: Call it from App**

In `src/renderer/App.tsx` change line 7 to `import { useApplyTheme } from './hooks/useTheme';` and line 14 to `useApplyTheme();`. `MermaidViewer.tsx:60` keeps `const { isDark } = useTheme();` unchanged.

- [ ] **Step 7: First paint in `index.html`**

Replace the `:root.light` splash rules (:38-45) with the same rules under `:root[data-appearance='light']`:

```html
    /* Light theme splash overrides */
    :root[data-appearance='light'] #splash {
      background: radial-gradient(ellipse 60% 50% at 50% 45%, #fafafa 0%, #e4e4e7 100%);
    }
    :root[data-appearance='light'] #splash-text { color: #52525b; }
    :root[data-appearance='light'] #splash-noise { opacity: 0.02; }
    :root[data-appearance='light'] .splash-logo-bg { fill: #e4e4e7; }
    :root[data-appearance='light'] .splash-logo-shape { fill: #52525b; }
```

Replace the flash-prevention script body (:47-55) with:

```html
  <script>
    // Flash prevention: apply the cached theme CSS before React loads
    (function() {
      try {
        var cached = JSON.parse(localStorage.getItem('claude-devtools-theme-css') || 'null');
        if (cached && typeof cached.css === 'string') {
          var style = document.createElement('style');
          style.id = 'theme-vars';
          style.textContent = cached.css;
          document.head.appendChild(style);
          document.documentElement.setAttribute('data-appearance', cached.appearance === 'light' ? 'light' : 'dark');
        }
      } catch (e) {}
    })();
  </script>
```

- [ ] **Step 8: Remove the light block from `index.css`**

- Delete the whole `:root.light { ... }` block (:215-420). Default Light now lives in `default-light.json`.
- Change `:root.light .skeleton-card::after` (:547) and `:root.light .skeleton-shimmer::after` (:581) to `:root[data-appearance='light'] .skeleton-card::after` and `:root[data-appearance='light'] .skeleton-shimmer::after`.
- Update the `body.theme-transitioning` comment (:438-439) to say "Applied by useApplyTheme when the theme changes."

- [ ] **Step 9: Settings: theme select lists built-ins**

`useSettingsConfig.ts`:
- `SafeConfig.general`: delete `theme: 'dark' | 'light' | 'system';`. Add a sibling `appearance: { themeId: string };`.
- In `safeConfig`, delete `theme: displayConfig?.general?.theme ?? 'dark',` and add `appearance: { themeId: displayConfig?.appearance?.themeId ?? DEFAULT_THEME_ID },`, importing `DEFAULT_THEME_ID` from `@shared/theme/builtins`.

`useSettingsHandlers.ts`:
- Change the type at :32 to `handleThemeChange: (themeId: string) => void;`.
- Replace :79-83 with:

```ts
  const handleThemeChange = useCallback(
    (themeId: string) => {
      void updateConfig('appearance', { themeId });
    },
    [updateConfig]
  );
```

`GeneralSection.tsx`:
- Replace `THEME_OPTIONS` (:40-44) with:

```ts
const THEME_OPTIONS = BUILTIN_THEMES.map((t) => ({ value: t.id, label: t.name }));
```

  importing `BUILTIN_THEMES` from `@shared/theme/builtins`.
- Change the prop at :52 to `readonly onThemeChange: (themeId: string) => void;`.
- Change the select at :328 to `value={safeConfig.appearance.themeId}`.

- [ ] **Step 10: Typecheck, lint, test**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all clean and passing. If `grep -rn "classList.*'light'\|root.light" src` prints anything, convert it to `data-appearance` the same way.

- [ ] **Step 11: Commit**

```bash
git add src/renderer test/renderer/utils/applyTheme.test.ts
git commit -m "feat(theme): apply themes from the engine and cache them for first paint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Terminal follows the theme

**Files:**
- Create: `src/renderer/components/terminal/xtermTheme.ts`
- Modify: `src/renderer/components/terminal/TerminalView.tsx` (:1-6 doc comment, :26-39 `readTheme`, :70, :116-123 observer)
- Test: `test/renderer/components/terminal/xtermTheme.test.ts`

**Interfaces:**
- Consumes: the `--ansi-*` variables from Task 5.
- Produces: `buildXtermTheme(read: (name: string, fallback: string) => string): ITheme`, `readXtermTheme(el: Element): ITheme`.

- [ ] **Step 1: Write the failing test**

```ts
// test/renderer/components/terminal/xtermTheme.test.ts
import { describe, expect, it } from 'vitest';

import { buildXtermTheme } from '../../../../src/renderer/components/terminal/xtermTheme';

describe('buildXtermTheme', () => {
  it('reads base colors and all 16 ANSI colors', () => {
    const values: Record<string, string> = {
      '--color-surface-sidebar': '#111111',
      '--color-text': '#eeeeee',
      '--ansi-red': '#ff5555',
      '--ansi-bright-white': '#ffffff',
    };
    const theme = buildXtermTheme((name, fallback) => values[name] ?? fallback);
    expect(theme.background).toBe('#111111');
    expect(theme.foreground).toBe('#eeeeee');
    expect(theme.cursor).toBe('#eeeeee');
    expect(theme.red).toBe('#ff5555');
    expect(theme.brightWhite).toBe('#ffffff');
    expect(theme.black).toBeTruthy();
    expect(theme.brightMagenta).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/renderer/components/terminal/xtermTheme.test.ts`
Expected: FAIL, cannot resolve `xtermTheme`.

- [ ] **Step 3: Implement**

```ts
// src/renderer/components/terminal/xtermTheme.ts
import type { ITheme } from '@xterm/xterm';

type Read = (name: string, fallback: string) => string;

const ANSI: [keyof ITheme, string, string][] = [
  ['black', '--ansi-black', '#000000'],
  ['red', '--ansi-red', '#cd3131'],
  ['green', '--ansi-green', '#0dbc79'],
  ['yellow', '--ansi-yellow', '#e5e510'],
  ['blue', '--ansi-blue', '#2472c8'],
  ['magenta', '--ansi-magenta', '#bc3fbc'],
  ['cyan', '--ansi-cyan', '#11a8cd'],
  ['white', '--ansi-white', '#e5e5e5'],
  ['brightBlack', '--ansi-bright-black', '#666666'],
  ['brightRed', '--ansi-bright-red', '#f14c4c'],
  ['brightGreen', '--ansi-bright-green', '#23d18b'],
  ['brightYellow', '--ansi-bright-yellow', '#f5f543'],
  ['brightBlue', '--ansi-bright-blue', '#3b8eea'],
  ['brightMagenta', '--ansi-bright-magenta', '#d670d6'],
  ['brightCyan', '--ansi-bright-cyan', '#29b8db'],
  ['brightWhite', '--ansi-bright-white', '#e5e5e5'],
];

export function buildXtermTheme(read: Read): ITheme {
  const background = read('--color-surface-sidebar', '#0f0f11');
  const foreground = read('--color-text', '#fafafa');
  const theme: ITheme = {
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: read('--color-border-emphasis', 'rgba(255, 255, 255, 0.2)'),
  };
  for (const [key, name, fallback] of ANSI) {
    (theme as Record<string, string>)[key] = read(name, fallback);
  }
  return theme;
}

/** Read from the terminal's own element so region overrides (Plan 4) apply. */
export function readXtermTheme(el: Element): ITheme {
  const style = getComputedStyle(el);
  return buildXtermTheme((name, fallback) => style.getPropertyValue(name).trim() || fallback);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/renderer/components/terminal/xtermTheme.test.ts`
Expected: PASS.

- [ ] **Step 5: Wire it into `TerminalView.tsx`**

- Delete `readTheme` (:26-39) and the `type ITheme` import. Import `readXtermTheme` from `./xtermTheme`.
- At :70 use `theme: readXtermTheme(container),`.
- Replace the observer (:116-123) with:

```ts
    // Follow theme changes (applyThemeCss bumps data-theme-rev on <html>)
    const themeObserver = new MutationObserver(() => {
      term.options.theme = readXtermTheme(container);
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme-rev'],
    });
```

- In the file's doc comment (:4-5), replace "by reading the CSS variables on the document root" with "by reading the theme's CSS variables on its own container".

- [ ] **Step 6: Typecheck, lint, test**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: clean and passing.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/components/terminal test/renderer/components/terminal
git commit -m "feat(theme): terminal reads ANSI colors and follows theme changes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Verify in the running app

**Files:** none changed unless a check fails.

- [ ] **Step 1: Full checks**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: clean and passing.

- [ ] **Step 2: Run the app**

Run: `pnpm dev`. Then check each of these:

1. Settings > General > Theme shows "Default Dark" and "Default Light" and nothing else.
2. Default Dark looks exactly like `main`: tab bar, sidebar, chat, a code block, a thinking block, a tool card, the composer.
3. Switching to Default Light looks exactly like `main`'s light mode, including skeleton loaders while a session loads.
4. Open the right-pane terminal and run `printf '\e[31mred \e[32mgreen \e[34mblue\e[0m\n'`. Colors show. Switch theme: the terminal background and colors follow without reopening it.
5. A Mermaid diagram in a session renders in dark style on Default Dark and light style on Default Light.
6. With Default Light active, quit and relaunch. The splash and first frame are light, with no dark flash.
7. In DevTools, `document.getElementById('theme-vars').textContent` starts with `:root:root {`, and `<html>` has `data-appearance` and `data-theme-rev`.

- [ ] **Step 3: Commit any fixes, then report**

Report which of the seven checks passed. Include a screenshot of each default theme if possible.

---

## Later plans (outline only)

**Plan 2: Theme files.** `ThemeStore` in main for `~/.claude/claude-devtools-themes/*.json`, using `fileViewWatcher.ts` as the watcher template. Optional `themes?: ThemesAPI` on `ElectronAPI` (browser mode shows built-ins only), with IPC per the spec. `schema.ts` tolerant parser. `importers/vscode.ts` with `jsonc-parser` (new dependency). Import (file dialog, paste) and export (first use of `dialog.showSaveDialog`). Built-ins Dark 2026, Light 2026 (VS Code, MIT; Bearded was dropped as GPL-3.0) and Dracula Classic, with tests that the VS Code-derived built-ins match a fresh import. `useTheme` resolves custom themes as well as built-ins. The General tab theme select lists all themes.

**Plan 3: Appearance tab and typography.** New `appearance` settings tab (`SettingsSection` union, tab array, `SettingsView` branch). The theme select moves there. Theme list with swatches, palette grid, Advanced roles and pinned variables with reset, Duplicate/Rename/Delete/Import/Export, autosave with Revert. Typography: `appearance.typography` config with deep merge in `mergeWithDefaults`, `--font-ui` and `--font-code` variables, Tailwind `fontFamily.sans/mono` pointing at them, font suggestions.

**Plan 4: Regions.** `data-region` on the region roots:
- `TabBar.tsx:267`, plus `ChatHistory.tsx:826` placed above the early returns at :820-823 (`chrome`)
- `PromptComposer.tsx:502` (`composer`)
- `UserChatGroup.tsx:442` (`you`)
- `AIChatGroup.tsx:395` (`claude`)
- `markdownComponents.tsx:193` (`claude.code`)
- `BaseItem.tsx:95` via a new passthrough prop, for `ThinkingItem` (`claude.thinking`)
- `LinkedToolItem.tsx:151` and `SubagentItem.tsx:258` (`claude.tools`)
- `Sidebar.tsx:93` (`sessions`)
- `RightPanel.tsx:141` (`right`)

Region resolution re-derives roles per region and emits only differing variables. Tailwind `fontSize` scale is redefined with `var(--font-scale, 1)`, plus per-region font and scale. The hard-coded color cleanup (about 80 spots) comes last.

---

## Carry-over from Plan 1 execution (12-11-2026)

Decisions made while executing, and follow-ups the reviews assigned to later plans.

**Deviations from the plan code above**
- Task 8: `useApplyTheme` applies nothing until config loads, and the first apply has no transition. The plan's code clobbered the first-paint cache.
- Task 9: both built-ins set `ansi.*` role overrides to xterm's default palette, so the terminal looks as it did before.
- Final review: `resolveTheme` drops unsafe pins via `isSafePin` and returns `warnings`. `isDarkBackground` comes from the final `--color-surface`.

**Decided 12-11-2026 (spec updated): role names, duplicate policy, built-ins**
- Role names are frozen as in the spec's Layer 2. Add `surface.hover` (from `currentLine`), `selection`, `diff.addedBg`, `diff.removedBg`, `search.highlight` and `search.highlightActive`. Keep the extra roles. `link` stays blue, and the importer copies `textLink.foreground`.
- Duplicate defaults to "Follow palette" (no pins), with "Exact copy" as the alternative, plus an "Unpin all" banner. Tune derivation to shrink the pin count.
- Light 2026 (VS Code, MIT) replaces Bearded Theme Light (GPL-3.0).

**Original notes (now resolved by the above)**
- Role vocabulary differs from the spec: no `selection`, `search.highlight`, `search.highlightActive` or `diff.*` background roles; extra `highlight`, `code.bg`, `card.bg`, `user.*`, `composer.accent`; `link` derives from blue, but the spec says cyan. Freeze names before themes are saved to disk, since the importer table maps onto the spec names.
- Palette slots `selection` and `currentLine` feed nothing yet.

**Plan 2**
- `schema.ts` should harden `parseColor` (arity), reject pin values with unbalanced quotes or parens, and warn on unknown role keys. Surface `ResolvedTheme.warnings`.
- Export the theme id regex from `src/shared/theme/` and use it in both ThemeStore and `configValidation`.
- Add tests for palette fallbacks (cyan->blue, pink->purple, orange<-given yellow, currentLine<-given selection).
- Splash colors should come from the cache. Mermaid `isDark` is resolved per instance and should come from the store or `data-appearance`.
- Version the first-paint cache.

**Plan 3**
- Default Dark pins 129 of 146 vars, so palette edits barely move a copy. Duplicate should offer "Follow palette" (unpinned, default) or "Exact copy", plus "Unpin all". Tune derivation to shrink the pin set, and track the count printed by `generate-default-pins.ts`.
- Add role cycle and self-reference tests. Restore compile-time exhaustiveness of role defaults.
- The typography CSS must join the first-paint cache.
- `mergeWithDefaults` should validate `appearance` and test the stale `general.theme` drop.

**Plan 4**
- Split `resolveTheme` into a reusable `resolveVars`. Find the variables an override feeds directly by diffing results with and without the override, unpinned; `CSS_VARS` has no dependency graph.
- Bump `data-theme-rev` whenever region CSS changes; the terminal only observes the rev.
- Main could pick `BrowserWindow` `backgroundColor` from the theme.
