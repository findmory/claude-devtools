# Themes, Plan 2: Theme Files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Themes become files: a tolerant schema, a VS Code importer, three new built-ins (Dark 2026, Light 2026, Dracula Classic), a main-process store for `~/.claude/claude-devtools-themes/` with a live folder watcher, a `themes` IPC domain, and a General-tab picker with "Import theme…".

**Architecture:** Pure modules in `src/shared/theme/` validate (`schema.ts`), convert (`importers/vscode.ts`), detect and import (`importTheme.ts`) theme files. `ThemeStore` in main owns the folder: list, get, save, delete, rename, duplicate, import, export, and a debounced watcher. The `themes` IPC domain exposes it as optional `window.electronAPI.themes`. A renderer `themeSlice` holds the list and the custom files, `useApplyTheme` resolves the active id against custom themes then built-ins, and the first-paint cache gains a version.

**Tech Stack:** TypeScript 5, React 18, Zustand 4, Electron 40, Vitest (happy-dom), tsx for scripts, `jsonc-parser` 3 (new).

**Spec:** `docs/superpowers/specs/2026-12-11-themes-design.md`, delivery step 2 ("Theme files"). Plan 1 (`docs/superpowers/plans/2026-12-11-themes-1-engine.md`) is merged; its "Carry-over from Plan 1 execution" section is binding and is covered here (see Self-review).

## Global Constraints

- Always use pnpm. Run `export PATH="$HOME/.nvm/versions/node/v22.17.1/bin:$PATH"` before pnpm.
- Vitest with happy-dom includes only `test/**/*.test.ts`. tsconfig covers `src/**/*` only.
- The package is ESM. Scripts run with `pnpm tsx` and must use `fileURLToPath(new URL('../..', import.meta.url))`, not `__dirname`.
- `src/shared/` is pure: no Node or DOM APIs.
- Import order: external packages, then path aliases (`@main`, `@renderer`, `@shared`, `@preload`), then relative.
- `pnpm lint` (eslint src/, with the sonarjs and security plugins) must have 0 errors. Run `pnpm exec eslint` and `pnpm exec prettier --write` on changed files. No eslint-disable. Pre-empt the rules that bit Plan 1:
  - `sonarjs/slow-regex` and `regex-complexity`: avoid backtracking regexes.
  - `security/detect-object-injection`: prefer Map or Object.entries over `obj[key]` with a variable key.
  - `sonarjs/no-alphabetical-sort`: pass a comparator.
  - naming-convention on quoted `--x` object keys: use tuple arrays.
- Error handling: main uses try/catch with `console.error` (or the existing logger) and returns safe defaults. The renderer keeps error state in Zustand. IPC validates parameters and degrades gracefully.
- Never write a theme value into CSS except through `resolveTheme`'s guarded path.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Spec values that apply to every task:

- Theme files: `"$schema": "claude-devtools-theme/v1"`, `"version": 1`. A color value is a palette slot name or a literal hex: `#rgb`, `#rrggbb` or `#rrggbbaa`. Only `name` and `palette` are required; missing `background` or `foreground` is an error.
- The role names are a file format and are frozen. New roles may be added; existing ones are never renamed. An unknown role key in a theme file is ignored with a warning, never silently.
- Region keys: `chrome`, `composer`, `you`, `claude`, `claude.prose`, `claude.code`, `claude.thinking`, `claude.tools`, `sessions`, `right`. Region properties: `background`, `text`, `textMuted`, `border`, `accent`. Plan 2 validates and stores `regions`; `resolveTheme` ignores them until Plan 4.
- Custom themes live in `~/.claude/claude-devtools-themes/<id>.json`. The file name is the id. Built-in ids are reserved: `default-dark`, `default-light`, `dark-2026`, `light-2026`, `dracula-classic`, in that picker order.
- Theme ids match `^[a-z0-9][a-z0-9-]{0,63}$` (`THEME_ID_RE`, exported from `src/shared/theme/ids.ts`).
- Format detection: a file with `palette` is native. A file with `colors` or `tokenColors`, or `"$schema": "vscode://schemas/color-theme"`, is VS Code. Anything else is rejected with "Not a theme file."
- The VS Code importer does not follow `include`; it warns instead. It reports unmapped `colors` keys as a count, not as warnings.
- Duplicate defaults to "Follow palette" (drops `--` pins, keeps non-pin role overrides). "Exact copy" keeps everything.
- First-paint cache key `claude-devtools-theme-css`, value `{ "v": 1, "css": string, "appearance": "dark" | "light", "splash"?: { "bg", "text", "logo" } }`. `index.html` ignores any other `v`.
- Test setup (`test/setup.ts`) fails any test that calls `console.error` or `console.warn` unless the test asserts it and then calls `mockClear()`. Never log user-file problems; return them.
- Tests set `HOME=/home/testuser`. Anything that touches the themes folder takes the folder as a constructor argument; tests use `fs.mkdtempSync`.

## Decisions made in this plan

- `selection` is a role only. No CSS variable is "the text selection color" today, so it stays unwired until Plan 3 or 4 adds one. `currentLine` becomes visible through `surface.hover` -> `--tool-item-hover-bg`.
- `parseThemeFile` is tolerant: fatal problems (`name`, `palette.background`, `palette.foreground`, a bad `id`, `version` other than 1) omit `theme`; any other bad value is dropped and listed in `errors`. Saves and imports are strict: any error fails them. Files on disk are listed with their errors and load when `theme` is present.
- The file name is the id. A stem that is not a valid id, or is a built-in id, is listed with an error and not loaded. A file whose own `id` differs from its name loads under the file name, with a warning.
- `rename` changes `name` only, so `appearance.themeId` stays valid.
- Imports always get a fresh id (a slug of the name, not in built-ins or existing files), so an import never overwrites anything.
- `HttpAPIClient` leaves `themes` undefined. Built-ins are bundled into the renderer, so browser mode lists them without IPC, and this matches the `fileViewer`, `agent` and `terminal` precedent. A stub would have to fake save, import and export with errors.
- IPC result shapes: list returns entries; get returns a theme or null; save, delete, rename, duplicate and export return `{ success, data?, error? }` (the preload unwraps them with `invokeIpcWithResult`, which throws on failure); imports return `ThemeImportResult` (`{ ok: true, theme, warnings, ... } | { ok: false, errors, warnings }`), and `importFromFile` returns null when the dialog is cancelled.
- `useApplyTheme` waits for config, and also for the theme list when the active id is not a built-in. Otherwise it would paint Default Dark, overwrite the first-paint cache, then switch.
- `isDark` readers (Mermaid) read `activeThemeIsDark` from the store, which `useApplyTheme` sets after each apply. Its initial value comes from `data-appearance`, which the first-paint script sets.
- Splash colors join the cache. Default Dark and Default Light keep `index.html`'s own splash exactly; other themes get a flat splash from `--color-surface`, `--color-text-secondary` and `--color-surface-raised` when all three are plain `#rrggbb`.

## File Structure

| File | Responsibility |
|---|---|
| `src/shared/theme/ids.ts` | `THEME_ID_RE`, `isValidThemeId`, `slugifyThemeId` |
| `src/shared/theme/color.ts` (modify) | `parseColor` arity, new `toHex` |
| `src/shared/theme/resolve.ts` (modify) | `isSafePin` rejects unbalanced quotes and parens |
| `src/shared/theme/roles.ts`, `cssVarMap.ts` (modify) | Six frozen role additions and their variables |
| `src/shared/theme/types.ts` (modify) | Region types, `THEME_SCHEMA`, `ThemeListEntry`, `ThemeDuplicateMode` |
| `src/shared/theme/schema.ts` | `parseThemeFile`, `isHexColor` |
| `src/shared/theme/importers/vscode.ts` | `importVscodeTheme`, `effectiveTokenColor` |
| `src/shared/theme/importTheme.ts` | `parseJsonc`, `detectThemeFormat`, `importThemeText`, `ThemeImportResult` |
| `src/shared/theme/summary.ts` | `themeSwatches`, `summarizeTheme` |
| `src/shared/theme/builtins/vscodeBuiltins.ts` | Ids, names and sources of the VS Code-derived built-ins |
| `src/shared/theme/builtins/dark-2026.json`, `light-2026.json` | Generated built-ins |
| `src/shared/theme/builtins/dracula-classic.json` | Hand-written built-in |
| `src/shared/theme/builtins/index.ts` (modify) | Five built-ins, `BUILTIN_THEME_IDS`, `isBuiltinThemeId`, `findTheme` |
| `scripts/theme/generate-vscode-builtins.ts` | Regenerates the two VS Code built-ins |
| `src/main/services/infrastructure/ThemeStore.ts` | Folder store, atomic writes, watcher |
| `src/main/ipc/themes.ts` | `themes` IPC domain |
| `src/shared/types/themes.ts` | `ThemesAPI` |
| `src/preload/constants/ipcChannels.ts`, `src/preload/index.ts` (modify) | Channels and bridge |
| `src/renderer/store/slices/themeSlice.ts` | Theme list, custom files, loading and error state, `activeThemeIsDark` |
| `src/renderer/hooks/useTheme.ts` (modify) | Resolve custom then built-in, wait for themes, store `isDark` |
| `src/renderer/utils/applyTheme.ts`, `src/renderer/index.html` (modify) | Cache v1 and splash |
| `src/renderer/utils/themeOptions.ts` | Select options, file problems, import message |
| `src/renderer/components/settings/sections/GeneralSection.tsx` (modify) | All themes in the select, file errors, Import button |

---
### Task 1: Hardening: ids, `parseColor` arity, balanced pins, palette fallback tests

Complete code given.

**Files:**
- Modify: `test/main/services/infrastructure/ConfigManager.links.test.ts:32-37` (stale baseline test)
- Create: `src/shared/theme/ids.ts`
- Modify: `src/shared/theme/color.ts:12` and `:29-33`
- Modify: `src/shared/theme/resolve.ts:12-27`
- Modify: `src/main/ipc/configValidation.ts:6` and `:205`
- Test: `test/shared/theme/ids.test.ts` (new), `test/shared/theme/color.test.ts`, `test/shared/theme/resolve.test.ts`, `test/shared/theme/palette.test.ts`

**Interfaces:**
- Produces: `THEME_ID_RE: RegExp`, `isValidThemeId(id: unknown): id is string`, `slugifyThemeId(name: string, taken: Iterable<string>): string` from `src/shared/theme/ids.ts`.
- Produces: `parseColor` returns null for `rgb()` without exactly 3 channels and `rgba()` without exactly 4.
- Produces: `isSafePin(name, value)` also requires balanced quotes and parens.

- [ ] **Step 1: Fix the stale baseline test**

`pnpm test` on this branch has one failure that predates Plan 2: `ConfigManager.links.test.ts` still asserts the removed `general.theme`. In `test/main/services/infrastructure/ConfigManager.links.test.ts`, replace:

```ts
    fs.writeFileSync(configPath, JSON.stringify({ general: { theme: 'dark' } }));
    const manager = await load();
    expect(manager.getConfig().links).toEqual({ repoChoices: {}, lastProfileDir: null });
    expect(manager.getConfig().general.theme).toBe('dark');
```

with:

```ts
    fs.writeFileSync(configPath, JSON.stringify({ general: { launchAtLogin: true } }));
    const manager = await load();
    expect(manager.getConfig().links).toEqual({ repoChoices: {}, lastProfileDir: null });
    expect(manager.getConfig().general.launchAtLogin).toBe(true);
```

Run: `pnpm install && pnpm test`
Expected: all test files pass (1 fewer failure than before this step).

- [ ] **Step 2: Write the failing tests**

Create `test/shared/theme/ids.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { isValidThemeId, slugifyThemeId, THEME_ID_RE } from '../../../src/shared/theme/ids';

describe('THEME_ID_RE', () => {
  it('accepts lowercase ids and rejects everything else', () => {
    for (const ok of ['default-dark', 'a', '2026', 'x'.repeat(64)])
      expect(THEME_ID_RE.test(ok)).toBe(true);
    for (const bad of ['', 'Bad', '-x', 'a b', 'a_b', 'x'.repeat(65), '../x']) {
      expect(THEME_ID_RE.test(bad), bad).toBe(false);
    }
    expect(isValidThemeId(3)).toBe(false);
  });
});

describe('slugifyThemeId', () => {
  it('lowercases and joins words with hyphens', () => {
    expect(slugifyThemeId('Dracula (Pro)!', [])).toBe('dracula-pro');
    expect(slugifyThemeId('  Light   2026 ', [])).toBe('light-2026');
  });

  it('falls back to "theme" when nothing is left', () => {
    expect(slugifyThemeId('***', [])).toBe('theme');
    expect(slugifyThemeId('Ünïcode', [])).toBe('n-code');
  });

  it('adds a counter on collision, including built-in ids', () => {
    expect(slugifyThemeId('Default Dark', ['default-dark'])).toBe('default-dark-2');
    expect(slugifyThemeId('Default Dark', ['default-dark', 'default-dark-2'])).toBe(
      'default-dark-3'
    );
  });

  it('caps length so the result is always a valid id', () => {
    const id = slugifyThemeId('word '.repeat(40), []);
    expect(id.length).toBeLessThanOrEqual(56);
    expect(id.endsWith('-')).toBe(false);
    expect(THEME_ID_RE.test(id)).toBe(true);
  });
});
```

Append to the end of `test/shared/theme/color.test.ts`:

```ts
describe('parseColor arity', () => {
  it('requires exactly 3 channels for rgb() and 4 for rgba()', () => {
    expect(parseColor('rgb(1, 2, 3, 0.5)')).toBeNull();
    expect(parseColor('rgba(1, 2, 3)')).toBeNull();
    expect(parseColor('rgba(1, 2, 3, 0.5, 9)')).toBeNull();
    expect(parseColor('RGBA(1, 2, 3, 0.5)')).toEqual({ r: 1, g: 2, b: 3, a: 0.5 });
    expect(parseColor('rgb((1, 2, 3)')).toBeNull();
  });
});
```

Append to the end of `test/shared/theme/resolve.test.ts`:

```ts
describe('isSafePin balance', () => {
  it('rejects unbalanced quotes and parens', () => {
    for (const v of ['url("x', "'a", 'rgba(1, 2, 3, 0.5', 'calc(1px))', ')(', 'a"b\'']) {
      expect(isSafePin('--x', v), v).toBe(false);
    }
  });

  it('accepts balanced values, including parens inside quotes', () => {
    for (const v of [
      'rgba(1, 2, 3, 0.5)',
      'calc((1px + 2px) * 2)',
      '"Fira Code", monospace',
      "'a(b'",
    ]) {
      expect(isSafePin('--x', v), v).toBe(true);
    }
  });
});
```

Append to the end of `test/shared/theme/palette.test.ts`:

```ts
describe('resolvePalette fallbacks (single slot given)', () => {
  const base = { background: '#000000', foreground: '#ffffff' };

  it('cyan falls back to blue', () => {
    expect(hexes(resolvePalette({ ...base, blue: '#0000ff' })).cyan).toBe('#0000ff');
  });

  it('pink falls back to purple', () => {
    expect(hexes(resolvePalette({ ...base, purple: '#800080' })).pink).toBe('#800080');
  });

  it('orange falls back to a given yellow', () => {
    expect(hexes(resolvePalette({ ...base, yellow: '#ffff00' })).orange).toBe('#ffff00');
  });

  it('currentLine falls back to a given selection', () => {
    expect(hexes(resolvePalette({ ...base, selection: '#333333' })).currentLine).toBe('#333333');
  });
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `pnpm vitest run test/shared/theme/ids.test.ts test/shared/theme/color.test.ts test/shared/theme/resolve.test.ts test/shared/theme/palette.test.ts`
Expected: FAIL. `ids.test.ts` cannot resolve `src/shared/theme/ids`; "parseColor arity" fails on `rgb(1, 2, 3, 0.5)`; "isSafePin balance" fails on `url("x`. The four palette fallback tests already PASS: they pin behaviour that exists but was untested.

- [ ] **Step 4: Create `src/shared/theme/ids.ts`**

```ts
/** Theme ids: lowercase letters, digits and hyphens, starting with a letter or digit, at most 64 characters. */
export const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

const SLUG_MAX = 56;

export function isValidThemeId(id: unknown): id is string {
  return typeof id === 'string' && THEME_ID_RE.test(id);
}

/**
 * Turns a display name into a theme id that is not in `taken`.
 * "Dracula (Pro)!" -> "dracula-pro". Adds -2, -3 ... on collision.
 * Pass built-in ids in `taken` so they are never reused.
 */
export function slugifyThemeId(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let base = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('-')
    .slice(0, SLUG_MAX);
  while (base.endsWith('-')) base = base.slice(0, -1);
  if (base.length === 0) base = 'theme';
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
```

- [ ] **Step 5: Harden `parseColor` in `src/shared/theme/color.ts`**

Replace the line `const FUNC_RE = /^rgba?\(([\s\S]*)\)$/i;` with:

```ts
const FUNC_RE = /^(rgba?)\(([^()]*)\)$/i;
```

and replace:

```ts
  const fn = FUNC_RE.exec(s);
  if (fn) {
    const parts = fn[1].split(',').map((p) => p.trim());
    if (parts.length !== 3 && parts.length !== 4) return null;
```

with:

```ts
  const fn = FUNC_RE.exec(s);
  if (fn) {
    // rgb() takes exactly 3 channels and rgba() exactly 4
    const arity = fn[1].toLowerCase() === 'rgba' ? 4 : 3;
    const parts = fn[2].split(',').map((p) => p.trim());
    if (parts.length !== arity) return null;
```

- [ ] **Step 6: Extend `isSafePin` in `src/shared/theme/resolve.ts`**

Replace the whole `isSafePin` doc comment and function with:

```ts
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
 * `url(` is not rejected on its own: the forbidden characters already stop a value from
 * leaving its declaration.
 */
export function isSafePin(name: string, value: string): boolean {
  return (
    PIN_NAME_RE.test(name) &&
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= PIN_VALUE_MAX &&
    !PIN_VALUE_FORBIDDEN_RE.test(value) &&
    isBalanced(value)
  );
}
```

- [ ] **Step 7: Reuse `THEME_ID_RE` in `src/main/ipc/configValidation.ts`**

Delete the line `const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;` (and the blank line after it). Replace `import * as path from 'path';` at the top with:

```ts
import { THEME_ID_RE } from '@shared/theme/ids';
import * as path from 'path';
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `pnpm vitest run test/shared/theme test/main/ipc/configValidation.test.ts`
Expected: PASS, 0 failed. The existing "accepts every pin in the built-in themes" test confirms the built-in pins are balanced.

- [ ] **Step 9: Lint, format, typecheck**

Run: `pnpm exec prettier --write src/shared/theme/*.ts src/main/ipc/configValidation.ts test/shared/theme test/main/services/infrastructure/ConfigManager.links.test.ts && pnpm exec eslint src/shared/theme src/main/ipc/configValidation.ts && pnpm typecheck`
Expected: no output from eslint, typecheck clean.

- [ ] **Step 10: Commit**

```bash
git add src/shared/theme/ids.ts src/shared/theme/color.ts src/shared/theme/resolve.ts src/main/ipc/configValidation.ts test/shared/theme test/main/services/infrastructure/ConfigManager.links.test.ts
git commit -m "feat(theme): theme ids, stricter rgb() arity and balanced pins

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Frozen role additions

Complete code given.

**Files:**
- Modify: `src/shared/theme/roles.ts` (`ROLE_KEYS` and `DEFAULTS`)
- Modify: `src/shared/theme/cssVarMap.ts` (four entries)
- Regenerate (expect no change): `src/shared/theme/builtins/default-dark.json`, `default-light.json`
- Test: `test/shared/theme/roles.test.ts`, `test/shared/theme/resolve.test.ts`

**Interfaces:**
- Consumes: `deriveRoles`, `CSS_VARS`, `resolveTheme` from Plan 1.
- Produces: role keys `surface.hover`, `selection`, `search.highlight`, `search.highlightActive`, `diff.addedBg`, `diff.removedBg` in `ROLE_KEYS` (the VS Code importer in Task 4 writes them).
- Produces: `--tool-item-hover-bg` <- `surface.hover`, `--highlight-bg` <- `search.highlightActive`, `--highlight-bg-inactive` <- `search.highlight`, `--diff-added-bg` <- `diff.addedBg`, `--diff-removed-bg` <- `diff.removedBg`. `selection` feeds no variable yet (no existing variable is the text selection color).

The defaults reuse the exact expressions those variables use today, so the derived values of the diff and search variables do not change. `--tool-item-hover-bg` changes derivation (from `surface.raised` at 50% to palette `currentLine`), but it is pinned in both defaults already, so the pins are unchanged. `link` stays blue.

- [ ] **Step 1: Write the failing tests**

Append to the end of `test/shared/theme/roles.test.ts`:

```ts
describe('frozen role additions', () => {
  it('derives hover, selection, search and diff backgrounds from the palette', () => {
    const p = resolvePalette({
      background: '#282A36',
      foreground: '#F8F8F2',
      selection: '#44475A',
      currentLine: '#6272A4',
      yellow: '#F1FA8C',
      green: '#50FA7B',
      red: '#FF5555',
    });
    const roles = deriveRoles(p, {});
    expect(hex(roles, 'surface.hover')).toBe('#6272a4');
    expect(hex(roles, 'selection')).toBe('#44475a');
    expect(hex(roles, 'search.highlightActive')).toBe('rgba(241, 250, 140, 0.7)');
    expect(hex(roles, 'search.highlight')).toBe('rgba(141, 146, 97, 0.5)');
    expect(hex(roles, 'diff.addedBg')).toBe('rgba(80, 250, 123, 0.15)');
    expect(hex(roles, 'diff.removedBg')).toBe('rgba(255, 85, 85, 0.15)');
  });
});
```

Append to the end of `test/shared/theme/resolve.test.ts`:

```ts
describe('new roles feed existing variables', () => {
  it('routes hover, search and diff roles to their variables', () => {
    const vars = resolveTheme({
      ...dracula,
      roles: {
        'surface.hover': '#010203',
        'search.highlight': '#111111',
        'search.highlightActive': '#222222',
        'diff.addedBg': '#00ff0022',
        'diff.removedBg': '#ff000022',
      },
    }).vars;
    expect(vars['--tool-item-hover-bg']).toBe('#010203');
    expect(vars['--highlight-bg-inactive']).toBe('#111111');
    expect(vars['--highlight-bg']).toBe('#222222');
    expect(vars['--diff-added-bg']).toBe('rgba(0, 255, 0, 0.133)');
    expect(vars['--diff-removed-bg']).toBe('rgba(255, 0, 0, 0.133)');
  });

  it('makes palette currentLine visible through the hover background', () => {
    const vars = resolveTheme({
      ...dracula,
      palette: { ...dracula.palette, currentLine: '#6272A4' },
    }).vars;
    expect(vars['--tool-item-hover-bg']).toBe('#6272a4');
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/shared/theme/roles.test.ts test/shared/theme/resolve.test.ts`
Expected: FAIL. "frozen role additions" gets `undefined` for `surface.hover`; "routes hover, search and diff roles" gets the derived values instead of the overrides.

- [ ] **Step 3: Add the roles in `src/shared/theme/roles.ts`**

In `ROLE_KEYS`, insert `'surface.hover',` after `'surface.sidebar',`; insert these after `'highlight',`:

```ts
  'selection',
  'search.highlight',
  'search.highlightActive',
```

and insert these after `'diff.removed',`:

```ts
  'diff.addedBg',
  'diff.removedBg',
```

In `DEFAULTS`, insert after the `'surface.sidebar'` entry:

```ts
  ['surface.hover', ({ p }) => p.currentLine],
```

after the `'highlight'` entry:

```ts
  ['selection', ({ p }) => p.selection],
  ['search.highlight', ({ r }) => withAlpha(mix(r('highlight'), r('surface.base'), 0.5), 0.5)],
  ['search.highlightActive', ({ r }) => withAlpha(r('highlight'), 0.7)],
```

and after the `'diff.removed'` entry:

```ts
  ['diff.addedBg', ({ r }) => withAlpha(r('diff.added'), 0.15)],
  ['diff.removedBg', ({ r }) => withAlpha(r('diff.removed'), 0.15)],
```

- [ ] **Step 4: Route the variables in `src/shared/theme/cssVarMap.ts`**

Replace these five entries:

```ts
  ['--highlight-bg', (r) => a(r.highlight, 0.7)],
  ['--highlight-bg-inactive', (r) => a(mix(r.highlight, r['surface.base'], 0.5), 0.5)],
  ['--tool-item-hover-bg', (r) => a(r['surface.raised'], 0.5)],
  ['--diff-added-bg', (r) => a(r['diff.added'], 0.15)],
  ['--diff-removed-bg', (r) => a(r['diff.removed'], 0.15)],
```

with, in the same places:

```ts
  ['--highlight-bg', (r) => c(r['search.highlightActive'])],
  ['--highlight-bg-inactive', (r) => c(r['search.highlight'])],
  ['--tool-item-hover-bg', (r) => c(r['surface.hover'])],
  ['--diff-added-bg', (r) => c(r['diff.addedBg'])],
  ['--diff-removed-bg', (r) => c(r['diff.removedBg'])],
```

`mix` is still used by `m()` in the same file; keep the import.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run test/shared/theme`
Expected: PASS, 0 failed, including both "reproduces today exactly" snapshot tests.

- [ ] **Step 6: Regenerate the pins and confirm nothing moved**

Run: `pnpm tsx scripts/theme/generate-default-pins.ts && git status --short src/shared/theme/builtins`
Expected output:

```text
default-dark: 126 pinned of 143
default-light: 121 pinned of 143
```

and `git status` lists nothing under `src/shared/theme/builtins`. If either JSON file changed, the snapshot tests are still the gate: rerun `pnpm vitest run test/shared/theme/builtins.test.ts`, and commit the regenerated files only if it passes.

- [ ] **Step 7: Lint, format, commit**

Run: `pnpm exec prettier --write src/shared/theme/roles.ts src/shared/theme/cssVarMap.ts test/shared/theme && pnpm exec eslint src/shared/theme && pnpm typecheck`
Expected: clean.

```bash
git add src/shared/theme/roles.ts src/shared/theme/cssVarMap.ts test/shared/theme
git commit -m "feat(theme): add hover, selection, search and diff background roles

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Region types and `schema.ts`

Complete code given.

**Files:**
- Modify: `src/shared/theme/types.ts`
- Create: `src/shared/theme/schema.ts`
- Test: `test/shared/theme/schema.test.ts`

**Interfaces:**
- Consumes: `THEME_ID_RE`, `slugifyThemeId` (Task 1), `isPaletteSlot`, `isRoleKey`, `isSafePin`.
- Produces in `types.ts`: `REGION_KEYS`, `RegionKey`, `REGION_PROPS`, `RegionProp`, `RegionOverride = Partial<Record<RegionProp, string>>`, `RegionOverrides = Partial<Record<RegionKey, RegionOverride>>`, `THEME_SCHEMA = 'claude-devtools-theme/v1'`; `ThemeFile.regions?: RegionOverrides`.
- Produces in `schema.ts`: `parseThemeFile(input: unknown, options?: { id?: string }): { theme?: ThemeFile; errors: string[]; warnings: string[] }` and `isHexColor(value: unknown): value is string`.

Rules, from the spec: field-level error messages (`palette.red: "#GG0000" is not a color`); unknown keys, palette slots, role keys, regions and region properties are dropped with a warning; missing `background` or `foreground` is an error. Role values may be hex, a palette slot or another role key (the engine already resolves role references). Region values may be hex or a palette slot. `options.id` wins over the file's own `id` (the store passes the file name, imports pass a fresh slug); with neither, the id is a slug of the name. `resolveTheme` ignores `regions` until Plan 4, and a test says so.

- [ ] **Step 1: Write the failing test**

Create `test/shared/theme/schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { resolveTheme } from '../../../src/shared/theme/resolve';
import { isHexColor, parseThemeFile } from '../../../src/shared/theme/schema';

const minimal = { name: 'Mini', palette: { background: '#000000', foreground: '#ffffff' } };

describe('parseThemeFile', () => {
  it('accepts a palette-only file and fills id, version and $schema', () => {
    const r = parseThemeFile(minimal);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.theme).toEqual({
      $schema: 'claude-devtools-theme/v1',
      version: 1,
      id: 'mini',
      name: 'Mini',
      palette: { background: '#000000', foreground: '#ffffff' },
    });
  });

  it('uses options.id over the file id', () => {
    const r = parseThemeFile({ ...minimal, id: 'other' }, { id: 'from-file-name' });
    expect(r.theme?.id).toBe('from-file-name');
  });

  it('rejects non-objects', () => {
    expect(parseThemeFile('x')).toEqual({ errors: ['Theme must be a JSON object'], warnings: [] });
    expect(parseThemeFile([]).theme).toBeUndefined();
  });

  it('makes missing background or foreground fatal', () => {
    const r = parseThemeFile({ name: 'X', palette: { background: '#000000' } });
    expect(r.theme).toBeUndefined();
    expect(r.errors).toEqual(['palette.foreground is required']);
    const r2 = parseThemeFile({ name: 'X', palette: { background: 'nope', foreground: '#fff' } });
    expect(r2.theme).toBeUndefined();
    expect(r2.errors).toEqual([
      'palette.background: "nope" is not a color',
      'palette.background is required',
    ]);
  });

  it('makes missing name, bad id and unknown version fatal', () => {
    expect(parseThemeFile({ palette: minimal.palette }).errors).toEqual(['name is required']);
    expect(parseThemeFile({ ...minimal, id: 'Bad Id' }).errors).toEqual([
      'id: "Bad Id" is not a valid id (a-z, 0-9, -)',
    ]);
    const v2 = parseThemeFile({ ...minimal, version: 2 });
    expect(v2.theme).toBeUndefined();
    expect(v2.errors).toEqual(['version: 2 is not supported (expected 1)']);
  });

  it('drops bad colors with field-level errors and keeps the theme', () => {
    const r = parseThemeFile({
      ...minimal,
      palette: { ...minimal.palette, red: '#GG0000', blue: 'rgb(0, 0, 255)' },
    });
    expect(r.errors).toEqual([
      'palette.red: "#GG0000" is not a color',
      'palette.blue: "rgb(0, 0, 255)" is not a color',
    ]);
    expect(r.theme?.palette).toEqual(minimal.palette);
  });

  it('warns on unknown keys, slots and roles, and drops them', () => {
    const r = parseThemeFile({
      ...minimal,
      extra: 1,
      palette: { ...minimal.palette, teal: '#008080' },
      roles: { 'surface.raised': '#111111', 'not.a.role': '#222222' },
    });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([
      'Unknown key "extra" ignored',
      'palette.teal: unknown slot ignored',
      'roles.not.a.role: unknown role ignored',
    ]);
    expect(r.theme?.roles).toEqual({ 'surface.raised': '#111111' });
  });

  it('accepts slot names, role references and safe pins in roles', () => {
    const r = parseThemeFile({
      ...minimal,
      roles: {
        'syntax.keyword': 'pink',
        'composer.accent': 'error',
        '--prose-body': '#f4f4f5',
        '--evil': 'red; } body {',
        '--quote': 'url("x',
        accent: 'blurple',
      },
    });
    expect(r.theme?.roles).toEqual({
      'syntax.keyword': 'pink',
      'composer.accent': 'error',
      '--prose-body': '#f4f4f5',
    });
    expect(r.errors).toEqual([
      'roles.--evil: "red; } body {" is not an allowed pinned value',
      'roles.--quote: "url(\\"x" is not an allowed pinned value',
      'roles.accent: "blurple" is not a color, palette slot or role',
    ]);
  });

  it('validates regions: keys, properties and values', () => {
    const r = parseThemeFile({
      ...minimal,
      regions: {
        you: { background: 'selection', border: '#bd93f9', glow: '#fff' },
        'claude.code': { background: '#21222C' },
        'claude.prose': { text: 'surface.raised' },
        footer: { background: '#000' },
        right: 'blue',
      },
    });
    expect(r.theme?.regions).toEqual({
      you: { background: 'selection', border: '#bd93f9' },
      'claude.code': { background: '#21222C' },
    });
    expect(r.warnings).toEqual([
      'regions.you.glow: unknown property ignored',
      'regions.footer: unknown region ignored',
    ]);
    expect(r.errors).toEqual([
      'regions.claude.prose.text: "surface.raised" is not a color or palette slot',
      'regions.right must be an object',
    ]);
  });

  it('warns on a foreign $schema', () => {
    expect(
      parseThemeFile({ ...minimal, $schema: 'vscode://schemas/color-theme' }).warnings
    ).toEqual(['$schema: expected "claude-devtools-theme/v1"']);
  });
});

describe('isHexColor', () => {
  it('accepts 3, 6 and 8 digit hex only', () => {
    for (const ok of ['#fff', '#FFFFFF', '#ffffff80']) expect(isHexColor(ok)).toBe(true);
    for (const bad of ['#ffff', 'fff', '#fffff', 'red', 3]) expect(isHexColor(bad)).toBe(false);
  });
});

describe('regions until Plan 4', () => {
  it('resolveTheme ignores regions', () => {
    const theme = parseThemeFile(minimal).theme!;
    const withRegions = { ...theme, regions: { you: { background: '#ff0000' } } };
    expect(resolveTheme(withRegions).vars).toEqual(resolveTheme(theme).vars);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/schema.test.ts`
Expected: FAIL, `src/shared/theme/schema` cannot be resolved.

- [ ] **Step 3: Add the region types to `src/shared/theme/types.ts`**

Insert before `export interface ThemeFile {`:

```ts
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
```

and in `ThemeFile` replace:

```ts
  /** Region overrides. Applied in Plan 4. */
  regions?: Record<string, Record<string, string>>;
```

with:

```ts
  /** Region overrides. Validated and stored now; `resolveTheme` ignores them until Plan 4. */
  regions?: RegionOverrides;
```

- [ ] **Step 4: Create `src/shared/theme/schema.ts`**

```ts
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
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme`
Expected: PASS, 0 failed.

- [ ] **Step 6: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/shared/theme/*.ts test/shared/theme/schema.test.ts && pnpm exec eslint src/shared/theme && pnpm typecheck`
Expected: clean.

```bash
git add src/shared/theme/types.ts src/shared/theme/schema.ts test/shared/theme/schema.test.ts
git commit -m "feat(theme): tolerant theme file schema with region validation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: VS Code importer

Complete code given.

**Files:**
- Modify: `src/shared/theme/color.ts` (add `toHex`)
- Create: `src/shared/theme/importers/vscode.ts`
- Test: `test/shared/theme/importers/vscode.test.ts`

**Interfaces:**
- Consumes: `parseColor`; `PALETTE_SLOTS`, region types and `THEME_SCHEMA` (Task 3); role keys from Task 2.
- Produces: `toHex(c: Rgba): string` (lowercase `#rrggbb`, or `#rrggbbaa` when translucent).
- Produces: `importVscodeTheme(input: Record<string, unknown>, options: { id: string; name?: string }): { theme: ThemeFile; warnings: string[]; usedKeys: string[]; unmappedCount: number }`. Input is an already-parsed object; JSONC parsing is Task 5.
- Produces: `effectiveTokenColor(rules: readonly { selector: string; foreground: string }[], scope: string): string | null`.

Mapping, from the spec tables. First present key wins. `null` values count as absent. All colors are normalized with `toHex`.
- **Palette:** per the spec's palette table. `comment` is the effective token color for `comment`. `cyan` falls back to the token color for `entity.name.type`. `pink` is the token color for `keyword.control` only if no other slot already has that color. If `editor.background` or `editor.foreground` is missing, a token rule with no `scope` supplies them (older themes put the editor colors there). Anything still missing is left out, and the schema reports it.
- **Roles:** per the spec's roles table, plus the 16 `terminal.ansi*` keys and the nine syntax roles from representative scopes (`keyword.control`, `string.quoted.double`, `constant.numeric`, `entity.name.function`, `entity.name.type`, `comment.line`, `variable.other`, `keyword.operator`, `punctuation.separator`).
- **Token rules:** a selector matches a scope when it equals it or is a prefix ending at a dot (`key` does not match `keyword`). The longest match wins; a later rule wins a tie. `scope` may be a string, a comma-separated string or an array. Descendant selectors (`string variable`) and exclusions (`a - b`) are skipped. Rules without `settings.foreground` are skipped, so a fontStyle-only rule never wins. `fontStyle` is ignored. A string `tokenColors` (a path to a `.tmTheme`) gives a warning.
- **Regions:** the spec gives key families (`titleBar.*`), so this plan fixes one key list per region property, chosen from keys present in both VS Code 2026 sources:

| Region | background | text | textMuted | border | accent |
|---|---|---|---|---|---|
| `chrome` | `titleBar.activeBackground`, `editorGroupHeader.tabsBackground` | `titleBar.activeForeground`, `tab.activeForeground` | `titleBar.inactiveForeground`, `tab.inactiveForeground` | `titleBar.border`, `editorGroupHeader.tabsBorder`, `tab.border` | `tab.activeBorderTop`, `tab.selectedBorderTop` |
| `composer` | `agentsChatInput.background`, `input.background` | `agentsChatInput.foreground`, `input.foreground` | `agentsChatInput.placeholderForeground`, `input.placeholderForeground` | `agentsChatInput.border`, `input.border` | `agentsChatInput.focusBorder` |
| `you` | `chat.requestBubbleBackground` | | | `chat.requestBorder` | |
| `claude.code` | `textCodeBlock.background`, `textPreformat.background` | `textPreformat.foreground` | | `textPreformat.border` | |
| `claude.thinking` | `textBlockQuote.background` | | | `textBlockQuote.border` | |
| `claude.tools` | `editorWidget.background` | `editorWidget.foreground` | | `editorWidget.border` | |
| `sessions` | `sideBar.background` | `sideBar.foreground` | | `sideBar.border` | |
| `right` | `panel.background`, `terminal.background` | `terminal.foreground` | | `panel.border` | |

  The spec also lists `list.hoverBackground` and `list.activeSelectionBackground` under `sessions`, but no region property fits them. `list.hoverBackground` already feeds the `surface.hover` role; `list.activeSelectionBackground` stays unmapped until regions gain a property for it (Plan 4).
- **Result:** `usedKeys` lists every `colors` key that fed the theme (sorted); `unmappedCount` counts the valid `colors` keys that fed nothing. `include` is not followed and produces a warning.

- [ ] **Step 1: Write the failing test**

Create `test/shared/theme/importers/vscode.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import {
  effectiveTokenColor,
  importVscodeTheme,
} from '../../../../src/shared/theme/importers/vscode';
import { parseThemeFile } from '../../../../src/shared/theme/schema';

const rules = (list: [string, string][]): { selector: string; foreground: string }[] =>
  list.map(([selector, foreground]) => ({ selector, foreground }));

describe('effectiveTokenColor', () => {
  it('picks the longest dot-prefix', () => {
    const r = rules([
      ['keyword', '#111111'],
      ['keyword.control', '#222222'],
      ['keyword.control.flow.x', '#333333'],
    ]);
    expect(effectiveTokenColor(r, 'keyword.control')).toBe('#222222');
    expect(effectiveTokenColor(r, 'keyword.operator')).toBe('#111111');
  });

  it('lets a later rule win a tie', () => {
    const r = rules([
      ['string', '#111111'],
      ['string', '#222222'],
    ]);
    expect(effectiveTokenColor(r, 'string.quoted.double')).toBe('#222222');
  });

  it('matches on segment boundaries only', () => {
    expect(effectiveTokenColor(rules([['key', '#111111']]), 'keyword.control')).toBeNull();
  });
});

describe('importVscodeTheme', () => {
  it('imports a colors-only file as a complete theme', () => {
    const r = importVscodeTheme(
      { colors: { 'editor.background': '#1E1E1E', 'editor.foreground': '#D4D4D4' } },
      { id: 'mini' }
    );
    expect(r.theme).toEqual({
      $schema: 'claude-devtools-theme/v1',
      version: 1,
      id: 'mini',
      name: 'Imported theme',
      palette: { background: '#1e1e1e', foreground: '#d4d4d4' },
    });
    expect(r.usedKeys).toEqual(['editor.background', 'editor.foreground']);
    expect(r.unmappedCount).toBe(0);
    expect(parseThemeFile(r.theme)).toEqual({ theme: r.theme, errors: [], warnings: [] });
  });

  it('takes the first present key per palette slot and keeps alpha', () => {
    const r = importVscodeTheme(
      {
        name: 'Fallbacks',
        colors: {
          'editor.background': '#000',
          foreground: '#ffffff',
          'terminal.ansiRed': '#aa0000',
          errorForeground: '#ff0000',
          'charts.yellow': '#ffff00',
          'terminal.ansiYellow': '#888800',
          'editor.selectionBackground': '#264f7880',
          'workbench.unknown': '#123456',
          'window.activeBorder': null,
        },
      },
      { id: 'f' }
    );
    expect(r.theme.name).toBe('Fallbacks');
    expect(r.theme.palette).toEqual({
      background: '#000000',
      foreground: '#ffffff',
      selection: '#264f7880',
      red: '#aa0000',
      yellow: '#ffff00',
    });
    expect(r.theme.roles).toEqual({
      error: '#ff0000',
      'ansi.red': '#aa0000',
      'ansi.yellow': '#888800',
    });
    expect(r.unmappedCount).toBe(1); // workbench.unknown
    expect(r.warnings).toEqual([]);
  });

  it('imports a tokenColors-only file using the scopeless rule for editor colors', () => {
    const r = importVscodeTheme(
      {
        tokenColors: [
          { settings: { foreground: '#F8F8F2', background: '#282A36' } },
          { scope: 'comment', settings: { foreground: '#6272A4' } },
          { scope: ['keyword', 'storage.type'], settings: { foreground: '#FF79C6' } },
          { scope: 'string, constant.other.symbol', settings: { foreground: '#F1FA8C' } },
          { scope: 'entity.name.type', settings: { foreground: '#8BE9FD', fontStyle: 'italic' } },
          { scope: 'string variable', settings: { foreground: '#000000' } },
          { scope: 'entity.name.function', settings: { fontStyle: 'bold' } },
        ],
      },
      { id: 't', name: 'Tokens' }
    );
    expect(r.theme.palette).toEqual({
      background: '#282a36',
      foreground: '#f8f8f2',
      comment: '#6272a4',
      cyan: '#8be9fd',
      pink: '#ff79c6',
    });
    expect(r.theme.roles).toEqual({
      'syntax.keyword': '#ff79c6',
      'syntax.string': '#f1fa8c',
      'syntax.type': '#8be9fd',
      'syntax.comment': '#6272a4',
      'syntax.operator': '#ff79c6',
    });
  });

  it('leaves pink unset when keyword.control matches another slot', () => {
    const r = importVscodeTheme(
      {
        colors: {
          'editor.background': '#000000',
          'editor.foreground': '#ffffff',
          'charts.purple': '#c586c0',
        },
        tokenColors: [{ scope: 'keyword.control', settings: { foreground: '#C586C0' } }],
      },
      { id: 'p' }
    );
    expect(r.theme.palette.pink).toBeUndefined();
    expect(r.theme.palette.purple).toBe('#c586c0');
  });

  it('maps roles, ANSI and regions from colors', () => {
    const r = importVscodeTheme(
      {
        colors: {
          'editor.background': '#121314',
          'editor.foreground': '#bfbfbf',
          'textLink.foreground': '#48a0c7',
          'diffEditor.insertedTextBackground': '#9ccc2c26',
          'list.hoverBackground': '#262728',
          'editor.findMatchBackground': '#9e6a03',
          'terminal.ansiBrightBlue': '#3b8eea',
          'input.background': '#191a1b',
          'agentsChatInput.background': '#202122',
          'chat.requestBubbleBackground': '#498fae26',
          'sideBar.background': '#191a1b',
          'panel.border': '#2a2b2c',
        },
      },
      { id: 'r' }
    );
    expect(r.theme.roles).toEqual({
      'surface.sidebar': '#191a1b',
      'surface.hover': '#262728',
      'border.default': '#2a2b2c',
      link: '#48a0c7',
      'diff.addedBg': '#9ccc2c26',
      'search.highlightActive': '#9e6a03',
      'ansi.brightBlue': '#3b8eea',
    });
    expect(r.theme.regions).toEqual({
      composer: { background: '#202122' },
      you: { background: '#498fae26' },
      sessions: { background: '#191a1b' },
      right: { border: '#2a2b2c' },
    });
    expect(r.unmappedCount).toBe(1); // input.background lost to agentsChatInput.background
  });

  it('warns about include, string tokenColors and bad colors', () => {
    const r = importVscodeTheme(
      {
        include: './base.json',
        tokenColors: './tokens.tmTheme',
        colors: { 'editor.background': '#000000', 'editor.foreground': 'blue' },
      },
      { id: 'w' }
    );
    expect(r.warnings).toEqual([
      'include "./base.json" is not followed, so colors it would add are missing',
      'colors.editor.foreground: "blue" is not a color',
      'tokenColors points to "./tokens.tmTheme", which is not followed; syntax colors use defaults',
    ]);
    expect(r.theme.palette.foreground).toBeUndefined();
    expect(parseThemeFile(r.theme).errors).toEqual(['palette.foreground is required']);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/importers/vscode.test.ts`
Expected: FAIL, `src/shared/theme/importers/vscode` cannot be resolved.

- [ ] **Step 3: Add `toHex` to `src/shared/theme/color.ts`**

Insert before `export function mix(`:

```ts
/** Lowercase `#rrggbb`, or `#rrggbbaa` when translucent */
export function toHex(c: Rgba): string {
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a >= 1 ? base : `${base}${hex2(c.a * 255)}`;
}
```

- [ ] **Step 4: Create `src/shared/theme/importers/vscode.ts`**

```ts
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
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme`
Expected: PASS, 0 failed.

- [ ] **Step 6: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/shared/theme/*.ts src/shared/theme/importers/*.ts test/shared/theme && pnpm exec eslint src/shared/theme && pnpm typecheck`
Expected: clean.

```bash
git add src/shared/theme/color.ts src/shared/theme/importers test/shared/theme/importers
git commit -m "feat(theme): import VS Code color themes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: JSONC parsing, format detection and `importThemeText`

Complete code given.

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml` (`pnpm add jsonc-parser`)
- Create: `src/shared/theme/importTheme.ts`
- Test: `test/shared/theme/importTheme.test.ts`

**Interfaces:**
- Consumes: `importVscodeTheme` (Task 4), `parseThemeFile` (Task 3), `slugifyThemeId` (Task 1).
- Produces:
  - `parseJsonc(text: string): { value: unknown; errors: string[] }`
  - `detectThemeFormat(value: unknown): 'native' | 'vscode' | null`
  - `NOT_A_THEME = 'Not a theme file.'`
  - `type ThemeImportResult = { ok: true; theme: ThemeFile; format: ThemeFormat; warnings: string[]; stats?: { usedKeys: number; unmappedCount: number } } | { ok: false; errors: string[]; warnings: string[] }`
  - `importThemeText(text: string, taken: Iterable<string>): ThemeImportResult`. The id is always `slugifyThemeId(name, taken)`. Any schema error fails the import.

`jsonc-parser` 3.x ships a UMD `main` and an ESM `module` with no `exports` map. Named imports work under Vitest, under `pnpm tsx` and in plain Node ESM (checked with `node --input-type=module -e "import { parse } from 'jsonc-parser'"`), so a named import is used. Only `importTheme.ts` imports it at runtime; the renderer and preload import its types only.

- [ ] **Step 1: Add the dependency**

Run: `pnpm add jsonc-parser`
Expected: `package.json` `dependencies` gains `"jsonc-parser": "^3.3.1"`.

- [ ] **Step 2: Write the failing test**

Create `test/shared/theme/importTheme.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import {
  detectThemeFormat,
  importThemeText,
  NOT_A_THEME,
  parseJsonc,
} from '../../../src/shared/theme/importTheme';

const VSCODE_JSONC = `// My theme
{
  "$schema": "vscode://schemas/color-theme",
  "name": "My Dark",
  "colors": {
    "editor.background": "#1e1e1e", // trailing comment
    "editor.foreground": "#d4d4d4",
    "unknown.key": "#ffffff",
  },
  /* block comment */
  "tokenColors": [],
}`;

describe('parseJsonc', () => {
  it('accepts comments and trailing commas', () => {
    expect(parseJsonc('{ "a": 1, /* x */ }')).toEqual({ value: { a: 1 }, errors: [] });
  });

  it('reports syntax errors', () => {
    expect(parseJsonc('{ "a": }').errors[0]).toMatch(/^Invalid JSON: ValueExpected at offset \d+$/);
  });
});

describe('detectThemeFormat', () => {
  it('detects native, VS Code, and neither', () => {
    expect(detectThemeFormat({ palette: {} })).toBe('native');
    expect(detectThemeFormat({ colors: {} })).toBe('vscode');
    expect(detectThemeFormat({ tokenColors: [] })).toBe('vscode');
    expect(detectThemeFormat({ $schema: 'vscode://schemas/color-theme' })).toBe('vscode');
    expect(detectThemeFormat({ name: 'x' })).toBeNull();
    expect(detectThemeFormat([])).toBeNull();
  });
});

describe('importThemeText', () => {
  it('imports a VS Code JSONC file with a fresh id', () => {
    const r = importThemeText(VSCODE_JSONC, ['my-dark']);
    expect(r).toEqual({
      ok: true,
      format: 'vscode',
      warnings: [],
      stats: { usedKeys: 2, unmappedCount: 1 },
      theme: {
        $schema: 'claude-devtools-theme/v1',
        version: 1,
        id: 'my-dark-2',
        name: 'My Dark',
        palette: { background: '#1e1e1e', foreground: '#d4d4d4' },
      },
    });
  });

  it('imports native text, replacing its id so nothing is overwritten', () => {
    const text = JSON.stringify({
      id: 'default-dark',
      name: 'Copy',
      palette: { background: '#000000', foreground: '#ffffff' },
      roles: { nope: '#000000' },
    });
    const r = importThemeText(text, ['default-dark']);
    expect(r.ok && r.theme.id).toBe('copy');
    expect(r.warnings).toEqual(['roles.nope: unknown role ignored']);
  });

  it('fails on schema errors, keeping warnings', () => {
    const text = JSON.stringify({ name: 'Bad', palette: { background: '#000' }, extra: 1 });
    expect(importThemeText(text, [])).toEqual({
      ok: false,
      errors: ['palette.foreground is required'],
      warnings: ['Unknown key "extra" ignored'],
    });
  });

  it('rejects text that is not a theme', () => {
    expect(importThemeText('{ "hello": 1 }', [])).toEqual({
      ok: false,
      errors: [NOT_A_THEME],
      warnings: [],
    });
    expect(importThemeText('nope', []).ok).toBe(false);
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm vitest run test/shared/theme/importTheme.test.ts`
Expected: FAIL, `src/shared/theme/importTheme` cannot be resolved.

- [ ] **Step 4: Create `src/shared/theme/importTheme.ts`**

```ts
// src/shared/theme/importTheme.ts
// One entry point for imported text: JSONC parse, format detection, VS Code conversion,
// then the native schema. Used by the main process for file and pasted imports.
import { parse, type ParseError, printParseErrorCode } from 'jsonc-parser';

import { importVscodeTheme } from './importers/vscode';
import { slugifyThemeId } from './ids';
import { parseThemeFile } from './schema';

import type { ThemeFile } from './types';

export type ThemeFormat = 'native' | 'vscode';

export const NOT_A_THEME = 'Not a theme file.';

export type ThemeImportResult =
  | {
      ok: true;
      theme: ThemeFile;
      format: ThemeFormat;
      warnings: string[];
      /** VS Code imports only: how many `colors` keys were used and how many had no match */
      stats?: { usedKeys: number; unmappedCount: number };
    }
  | { ok: false; errors: string[]; warnings: string[] };

const VSCODE_SCHEMA = 'vscode://schemas/color-theme';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** JSON with comments and trailing commas, as VS Code theme files are written */
export function parseJsonc(text: string): { value: unknown; errors: string[] } {
  const parseErrors: ParseError[] = [];
  const value: unknown = parse(text, parseErrors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  const errors = parseErrors.map(
    (e) => `Invalid JSON: ${printParseErrorCode(e.error)} at offset ${e.offset}`
  );
  return { value, errors };
}

/** `palette` means native. `colors`, `tokenColors` or the VS Code schema means VS Code. */
export function detectThemeFormat(value: unknown): ThemeFormat | null {
  if (!isPlainObject(value)) return null;
  if ('palette' in value) return 'native';
  if ('colors' in value || 'tokenColors' in value || value.$schema === VSCODE_SCHEMA) {
    return 'vscode';
  }
  return null;
}

/**
 * Imports theme text as a new custom theme. The id is always a fresh slug of the name
 * that is not in `taken`, so an import never overwrites an existing theme.
 * Any schema error fails the import; warnings are passed back to show the user.
 */
export function importThemeText(text: string, taken: Iterable<string>): ThemeImportResult {
  const { value, errors: jsonErrors } = parseJsonc(text);
  if (jsonErrors.length > 0) return { ok: false, errors: jsonErrors, warnings: [] };
  const format = detectThemeFormat(value);
  if (!format || !isPlainObject(value)) return { ok: false, errors: [NOT_A_THEME], warnings: [] };

  const rawName = typeof value.name === 'string' ? value.name.trim() : '';
  const id = slugifyThemeId(rawName, taken);

  if (format === 'native') {
    const parsed = parseThemeFile(value, { id });
    if (!parsed.theme || parsed.errors.length > 0) {
      return { ok: false, errors: parsed.errors, warnings: parsed.warnings };
    }
    return { ok: true, theme: parsed.theme, format, warnings: parsed.warnings };
  }

  const imported = importVscodeTheme(value, { id });
  const parsed = parseThemeFile(imported.theme, { id });
  const warnings = [...imported.warnings, ...parsed.warnings];
  if (!parsed.theme || parsed.errors.length > 0) {
    return { ok: false, errors: parsed.errors, warnings };
  }
  return {
    ok: true,
    theme: parsed.theme,
    format,
    warnings,
    stats: { usedKeys: imported.usedKeys.length, unmappedCount: imported.unmappedCount },
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm vitest run test/shared/theme`
Expected: PASS, 0 failed.

- [ ] **Step 6: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/shared/theme/importTheme.ts test/shared/theme/importTheme.test.ts && pnpm exec eslint src/shared/theme && pnpm typecheck`
Expected: clean.

```bash
git add package.json pnpm-lock.yaml src/shared/theme/importTheme.ts test/shared/theme/importTheme.test.ts
git commit -m "feat(theme): detect and import native or VS Code theme text

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Built-ins: Dark 2026, Light 2026, Dracula Classic

Complete code given.

**Files:**
- Create: `src/shared/theme/builtins/vscodeBuiltins.ts`
- Create: `scripts/theme/generate-vscode-builtins.ts`
- Create (generated): `src/shared/theme/builtins/dark-2026.json`, `light-2026.json`
- Create: `src/shared/theme/builtins/dracula-classic.json`
- Create: `src/shared/theme/summary.ts`
- Modify: `src/shared/theme/types.ts` (add `ThemeListEntry`)
- Replace: `src/shared/theme/builtins/index.ts`
- Test: `test/shared/theme/builtinFiles.test.ts` (new), `test/shared/theme/builtins.test.ts`

**Interfaces:**
- Consumes: `parseJsonc` (Task 5), `importVscodeTheme` (Task 4), `parseThemeFile` (Task 3), `isSafePin`, `resolvePalette`, `formatColor`.
- Produces in `builtins/index.ts`: `DEFAULT_THEME_ID`, `BUILTIN_THEMES` (5, in order), `BUILTIN_THEME_IDS: readonly string[]`, `isBuiltinThemeId(id: string): boolean`, `getBuiltinTheme(id)`, `findTheme(id: string, custom?: readonly ThemeFile[]): ThemeFile` (custom, then built-in, then Default Dark), `resolveThemeById(id: string, custom?: readonly ThemeFile[]): ResolvedTheme`.
- Produces in `types.ts`: `interface ThemeListEntry { id: string; name: string; builtIn: boolean; swatches: string[]; errors?: string[] }`. A custom entry with empty `swatches` could not be loaded.
- Produces in `summary.ts`: `themeSwatches(theme: ThemeFile): string[]` (background, foreground, purple, blue, green, yellow, red, pink) and `summarizeTheme(theme: ThemeFile, builtIn: boolean, errors?: readonly string[]): ThemeListEntry`.
- Produces: `VSCODE_BUILTINS: readonly { id: string; name: string; source: string }[]`.

Dark 2026's source has no `name` (VS Code's "Generate Color Theme From Current Settings" omits it), so names come from `VSCODE_BUILTINS`. Dracula Classic is the spec appendix as written: its palette (no `blue`, so `blue` falls back to `cyan`) and the Terminal.app ANSI table as `ansi.*` roles.

- [ ] **Step 1: Write the failing tests**

In `test/shared/theme/builtins.test.ts`, replace:

```ts
  it('lists Default Dark first, then Default Light', () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual(['default-dark', 'default-light']);
```

with:

```ts
  it('lists the built-ins in picker order', () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
```

Create `test/shared/theme/builtinFiles.test.ts`:

```ts
import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import {
  BUILTIN_THEMES,
  findTheme,
  isBuiltinThemeId,
  resolveThemeById,
} from '../../../src/shared/theme/builtins';
import { VSCODE_BUILTINS } from '../../../src/shared/theme/builtins/vscodeBuiltins';
import { parseJsonc } from '../../../src/shared/theme/importTheme';
import { importVscodeTheme } from '../../../src/shared/theme/importers/vscode';
import { isSafePin } from '../../../src/shared/theme/resolve';
import { parseThemeFile } from '../../../src/shared/theme/schema';
import { summarizeTheme } from '../../../src/shared/theme/summary';

import type { ThemeFile } from '../../../src/shared/theme/types';

const builtinsDir = path.resolve(__dirname, '../../../src/shared/theme/builtins');

describe('VS Code-derived built-ins', () => {
  for (const { id, name, source } of VSCODE_BUILTINS) {
    it(`${id} matches a fresh import of ${source}`, () => {
      const text = fs.readFileSync(path.join(builtinsDir, 'sources', source), 'utf8');
      const { value, errors } = parseJsonc(text);
      expect(errors).toEqual([]);
      const fresh = importVscodeTheme(value as Record<string, unknown>, { id, name });
      expect(fresh.warnings).toEqual([]);
      const committed = JSON.parse(
        fs.readFileSync(path.join(builtinsDir, `${id}.json`), 'utf8')
      ) as ThemeFile;
      expect(committed).toEqual(fresh.theme);
    });
  }

  it('ships the VS Code license next to the sources', () => {
    const license = fs.readFileSync(path.join(builtinsDir, 'sources/LICENSE-vscode.txt'), 'utf8');
    expect(license).toContain('Copyright (c) 2015 - present Microsoft Corporation');
  });
});

describe('every built-in', () => {
  for (const theme of BUILTIN_THEMES) {
    it(`${theme.id} parses with zero errors and zero warnings`, () => {
      const parsed = parseThemeFile(theme, { id: theme.id });
      expect(parsed.errors).toEqual([]);
      expect(parsed.warnings).toEqual([]);
      expect(parsed.theme?.id).toBe(theme.id);
    });

    it(`${theme.id} has only safe pins`, () => {
      for (const [k, v] of Object.entries(theme.roles ?? {})) {
        if (k.startsWith('--')) expect(isSafePin(k, v), k).toBe(true);
      }
    });
  }

  it('reports the right light/dark hint', () => {
    expect(resolveThemeById('dark-2026').isDarkBackground).toBe(true);
    expect(resolveThemeById('light-2026').isDarkBackground).toBe(false);
    expect(resolveThemeById('dracula-classic').isDarkBackground).toBe(true);
  });
});

describe('Dracula Classic', () => {
  it('uses the official palette and the Terminal.app ANSI colors', () => {
    const vars = resolveThemeById('dracula-classic').vars;
    expect(vars['--color-surface']).toBe('#282a36');
    expect(vars['--color-text']).toBe('#f8f8f2');
    expect(vars['--syntax-keyword']).toBe('#ff79c6');
    expect(vars['--ansi-blue']).toBe('#bd93f9');
    expect(vars['--ansi-bright-red']).toBe('#ff6e67');
    expect(vars['--ansi-white']).toBe('#f8f8f2');
  });
});

describe('findTheme', () => {
  const custom: ThemeFile = {
    version: 1,
    id: 'mine',
    name: 'Mine',
    palette: { background: '#000000', foreground: '#ffffff' },
  };

  it('prefers custom themes, then built-ins, then Default Dark', () => {
    expect(findTheme('mine', [custom]).name).toBe('Mine');
    expect(findTheme('dracula-classic', [custom]).id).toBe('dracula-classic');
    expect(findTheme('gone', [custom]).id).toBe('default-dark');
    expect(resolveThemeById('mine', [custom]).vars['--color-surface']).toBe('#000000');
  });

  it('knows which ids are reserved', () => {
    expect(isBuiltinThemeId('light-2026')).toBe(true);
    expect(isBuiltinThemeId('mine')).toBe(false);
  });
});

describe('summarizeTheme', () => {
  it('builds a list entry with eight swatches', () => {
    const entry = summarizeTheme(findTheme('dracula-classic'), true);
    expect(entry).toEqual({
      id: 'dracula-classic',
      name: 'Dracula Classic',
      builtIn: true,
      swatches: [
        '#282a36',
        '#f8f8f2',
        '#bd93f9',
        '#8be9fd',
        '#50fa7b',
        '#f1fa8c',
        '#ff5555',
        '#ff79c6',
      ],
    });
    expect(summarizeTheme(findTheme('dark-2026'), false, ['x']).errors).toEqual(['x']);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/shared/theme/builtins.test.ts test/shared/theme/builtinFiles.test.ts`
Expected: FAIL. `builtinFiles.test.ts` cannot resolve `builtins/vscodeBuiltins`; "lists the built-ins in picker order" gets two ids.

- [ ] **Step 3: Create `src/shared/theme/builtins/vscodeBuiltins.ts`**

```ts
/** Built-ins generated from VS Code sources by scripts/theme/generate-vscode-builtins.ts */
export const VSCODE_BUILTINS: readonly { id: string; name: string; source: string }[] = [
  { id: 'dark-2026', name: 'Dark 2026', source: 'dark-2026.vscode.jsonc' },
  { id: 'light-2026', name: 'Light 2026', source: 'light-2026.vscode.jsonc' },
];
```

- [ ] **Step 4: Create `scripts/theme/generate-vscode-builtins.ts`**

```ts
// Regenerates the VS Code-derived built-ins from their committed sources.
// Run after changing the importer: pnpm tsx scripts/theme/generate-vscode-builtins.ts
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { parseJsonc } from '../../src/shared/theme/importTheme';
import { VSCODE_BUILTINS } from '../../src/shared/theme/builtins/vscodeBuiltins';
import { importVscodeTheme } from '../../src/shared/theme/importers/vscode';

const root = fileURLToPath(new URL('../..', import.meta.url));
const dir = path.join(root, 'src/shared/theme/builtins');

for (const { id, name, source } of VSCODE_BUILTINS) {
  const text = fs.readFileSync(path.join(dir, 'sources', source), 'utf8');
  const { value, errors } = parseJsonc(text);
  if (errors.length > 0 || typeof value !== 'object' || value === null) {
    throw new Error(`${source}: ${errors.join('; ') || 'not an object'}`);
  }
  const result = importVscodeTheme(value as Record<string, unknown>, { id, name });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(result.theme, null, 2) + '\n');
  console.log(
    `${id}: ${result.usedKeys.length} keys used, ${result.unmappedCount} unmapped, ${result.warnings.length} warnings`
  );
}
```

- [ ] **Step 5: Generate Dark 2026 and Light 2026**

Run: `pnpm tsx scripts/theme/generate-vscode-builtins.ts && pnpm exec prettier --write src/shared/theme/builtins/dark-2026.json src/shared/theme/builtins/light-2026.json`
Expected output from the script:

```text
dark-2026: 49 keys used, 283 unmapped, 0 warnings
light-2026: 49 keys used, 301 unmapped, 0 warnings
```

Open `src/shared/theme/builtins/dark-2026.json` and check `"background": "#121314"`, `"foreground": "#bbbebf"`, `"link": "#48a0c7"` and a `regions.composer.background` of `"#202122"`. Dark 2026 has no `ansi.*` roles: its terminal colors are commented out in the source, so the terminal derives them from the palette.

- [ ] **Step 6: Create `src/shared/theme/builtins/dracula-classic.json`**

```json
{
  "$schema": "claude-devtools-theme/v1",
  "version": 1,
  "id": "dracula-classic",
  "name": "Dracula Classic",
  "palette": {
    "background": "#282A36",
    "foreground": "#F8F8F2",
    "selection": "#44475A",
    "currentLine": "#6272A4",
    "comment": "#6272A4",
    "red": "#FF5555",
    "orange": "#FFB86C",
    "yellow": "#F1FA8C",
    "green": "#50FA7B",
    "cyan": "#8BE9FD",
    "purple": "#BD93F9",
    "pink": "#FF79C6"
  },
  "roles": {
    "ansi.black": "#282A36",
    "ansi.red": "#FF5555",
    "ansi.green": "#50FA7B",
    "ansi.yellow": "#F1FA8C",
    "ansi.blue": "#BD93F9",
    "ansi.magenta": "#FF79C6",
    "ansi.cyan": "#8BE9FD",
    "ansi.white": "#F8F8F2",
    "ansi.brightBlack": "#44475A",
    "ansi.brightRed": "#FF6E67",
    "ansi.brightGreen": "#5AF78E",
    "ansi.brightYellow": "#FFFFA5",
    "ansi.brightBlue": "#CAA9FA",
    "ansi.brightMagenta": "#FF92D0",
    "ansi.brightCyan": "#9AEDFE",
    "ansi.brightWhite": "#F8F8F2"
  }
}
```

- [ ] **Step 7: Add `ThemeListEntry` to `src/shared/theme/types.ts`**

Append to the end of the file:

```ts
/** One row in the theme picker */
export interface ThemeListEntry {
  id: string;
  name: string;
  builtIn: boolean;
  /** Palette colors for a swatch strip: background, foreground, purple, blue, green, yellow, red, pink */
  swatches: string[];
  /** Problems found in the file. A custom entry without `swatches` could not be loaded. */
  errors?: string[];
}
```

- [ ] **Step 8: Create `src/shared/theme/summary.ts`**

```ts
import { formatColor } from './color';
import { resolvePalette } from './palette';

import type { ThemeFile, ThemeListEntry } from './types';

const SWATCH_SLOTS = [
  'background',
  'foreground',
  'purple',
  'blue',
  'green',
  'yellow',
  'red',
  'pink',
] as const;

export function themeSwatches(theme: ThemeFile): string[] {
  const palette = resolvePalette(theme.palette);
  return SWATCH_SLOTS.map((slot) => formatColor(palette[slot]));
}

export function summarizeTheme(
  theme: ThemeFile,
  builtIn: boolean,
  errors: readonly string[] = []
): ThemeListEntry {
  return {
    id: theme.id,
    name: theme.name,
    builtIn,
    swatches: themeSwatches(theme),
    ...(errors.length > 0 ? { errors: [...errors] } : {}),
  };
}
```

- [ ] **Step 9: Replace `src/shared/theme/builtins/index.ts`**

```ts
import { resolveTheme } from '../resolve';

import dark2026 from './dark-2026.json';
import defaultDark from './default-dark.json';
import defaultLight from './default-light.json';
import draculaClassic from './dracula-classic.json';
import light2026 from './light-2026.json';

import type { ResolvedTheme, ThemeFile } from '../types';

export const DEFAULT_THEME_ID = 'default-dark';

export const BUILTIN_THEMES: readonly ThemeFile[] = [
  defaultDark as unknown as ThemeFile,
  defaultLight as unknown as ThemeFile,
  dark2026 as unknown as ThemeFile,
  light2026 as unknown as ThemeFile,
  draculaClassic as unknown as ThemeFile,
];

export const BUILTIN_THEME_IDS: readonly string[] = BUILTIN_THEMES.map((t) => t.id);

export function isBuiltinThemeId(id: string): boolean {
  return BUILTIN_THEME_IDS.includes(id);
}

export function getBuiltinTheme(id: string): ThemeFile | undefined {
  return BUILTIN_THEMES.find((t) => t.id === id);
}

/** Custom themes first, then built-ins, then Default Dark */
export function findTheme(id: string, custom: readonly ThemeFile[] = []): ThemeFile {
  return (
    custom.find((t) => t.id === id) ?? getBuiltinTheme(id) ?? getBuiltinTheme(DEFAULT_THEME_ID)!
  );
}

export function resolveThemeById(id: string, custom: readonly ThemeFile[] = []): ResolvedTheme {
  return resolveTheme(findTheme(id, custom));
}
```

- [ ] **Step 10: Run the tests to verify they pass**

Run: `pnpm vitest run test/shared/theme`
Expected: PASS, 0 failed.

- [ ] **Step 11: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/shared/theme/*.ts src/shared/theme/builtins/*.ts src/shared/theme/builtins/*.json scripts/theme test/shared/theme && pnpm exec eslint src/shared/theme && pnpm typecheck`
Expected: clean. Never run prettier on `src/shared/theme/builtins/sources/`: those files are VS Code's text and must stay as committed.

```bash
git add scripts/theme/generate-vscode-builtins.ts src/shared/theme test/shared/theme
git commit -m "feat(theme): add Dark 2026, Light 2026 and Dracula Classic built-ins

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Main-process `ThemeStore` and folder watcher

Complete code given.

**Files:**
- Modify: `src/shared/theme/types.ts` (add `ThemeDuplicateMode`)
- Create: `src/main/services/infrastructure/ThemeStore.ts`
- Modify: `src/main/services/infrastructure/index.ts` (barrel)
- Test: `test/main/services/infrastructure/ThemeStore.test.ts`

**Interfaces:**
- Consumes: `BUILTIN_THEME_IDS`, `getBuiltinTheme`, `isBuiltinThemeId` (Task 6), `THEME_ID_RE`, `slugifyThemeId` (Task 1), `importThemeText`, `ThemeImportResult` (Task 5), `parseThemeFile` (Task 3), `summarizeTheme` (Task 6).
- Produces: `type ThemeDuplicateMode = 'follow-palette' | 'exact'` in `src/shared/theme/types.ts`.
- Produces from `ThemeStore.ts`: `THEMES_DIR` (`~/.claude/claude-devtools-themes`, next to `claude-devtools-config.json`, as `ConfigManager` locates `~/.claude` with `os.homedir()`), `THEME_WATCH_DEBOUNCE_MS = 100`, `MAX_THEME_FILE_BYTES` (2 MB), `interface ThemeOpResult<T> { success: boolean; data?: T; error?: string }`, and `class ThemeStore`:
  - `constructor(dir?: string)`, `get directory(): string`
  - `list(): Promise<ThemeListEntry[]>`: built-ins in order, then custom by name
  - `get(id: string): Promise<ThemeFile | null>`
  - `save(input: unknown): Promise<ThemeOpResult<ThemeFile>>`
  - `delete(id: string): Promise<ThemeOpResult<null>>`
  - `rename(id: string, name: string): Promise<ThemeOpResult<ThemeFile>>`
  - `duplicate(id: string, name: string, mode: ThemeDuplicateMode): Promise<ThemeOpResult<ThemeFile>>`
  - `importText(text: string): Promise<ThemeImportResult>`, `importFile(filePath: string): Promise<ThemeImportResult>`
  - `exportTo(id: string, filePath: string): Promise<ThemeOpResult<string>>`
  - `watch(onChange: () => void): boolean`, `unwatch(): void`

Behaviour:
- Writes go to a dot-prefixed `.tmp` file in the same folder, then `rename` over `<id>.json`. The watcher ignores names that don't end in `.json`, so temp files never trigger it.
- The watcher follows `src/main/utils/fileViewWatcher.ts`: watch the folder (created first), one 100 ms trailing debounce, close on `error`.
- Problems in a file (errors and warnings) go into the entry's `errors`. Nothing is logged for user files, so the store never trips the console spies in `test/setup.ts`.

- [ ] **Step 1: Write the failing test**

Create `test/main/services/infrastructure/ThemeStore.test.ts`:

```ts
/**
 * ThemeStore against a real temp folder. The watcher test waits on real fs events.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThemeStore } from '../../../../src/main/services/infrastructure/ThemeStore';

import type { ThemeFile } from '../../../../src/shared/theme/types';

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const mine: ThemeFile = {
  $schema: 'claude-devtools-theme/v1',
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
  roles: { accent: 'pink', '--prose-body': '#eeeeee' },
};

describe('ThemeStore', () => {
  let dir: string;
  let store: ThemeStore;

  beforeEach(() => {
    dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'themes-')), 'claude-devtools-themes');
    store = new ThemeStore(dir);
  });

  afterEach(() => {
    store.unwatch();
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  });

  const write = (name: string, content: string): void => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };

  it('lists only built-ins when the folder does not exist', async () => {
    const ids = (await store.list()).map((e) => e.id);
    expect(ids).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
  });

  it('saves atomically and lists the theme with swatches', async () => {
    const saved = await store.save(mine);
    expect(saved).toEqual({ success: true, data: mine });
    expect(fs.readdirSync(dir)).toEqual(['mine.json']);
    const entry = (await store.list()).find((e) => e.id === 'mine');
    expect(entry).toMatchObject({ name: 'Mine', builtIn: false });
    expect(entry?.swatches[0]).toBe('#101010');
    expect(entry?.errors).toBeUndefined();
    expect(await store.get('mine')).toEqual(mine);
  });

  it('rejects built-in ids and invalid themes on save', async () => {
    expect(await store.save({ ...mine, id: 'default-dark' })).toEqual({
      success: false,
      error: '"default-dark" is a built-in theme and can\'t be overwritten',
    });
    expect(await store.save({ name: 'x', palette: {} })).toEqual({
      success: false,
      error: 'palette.background is required; palette.foreground is required',
    });
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('lists broken files with errors instead of throwing', async () => {
    write('broken.json', '{ nope');
    write('Bad Name.json', JSON.stringify(mine));
    write('default-light.json', JSON.stringify(mine));
    write('no-bg.json', JSON.stringify({ name: 'No bg', palette: { foreground: '#fff' } }));
    write('notes.txt', 'ignored');
    const custom = (await store.list()).filter((e) => !e.builtIn);
    expect(custom).toEqual([
      {
        id: 'Bad Name',
        name: 'Bad Name.json',
        builtIn: false,
        swatches: [],
        errors: ['File name "Bad Name.json" is not a valid theme id (a-z, 0-9, -)'],
      },
      {
        id: 'broken',
        name: 'broken.json',
        builtIn: false,
        swatches: [],
        errors: ['Could not read file: not valid JSON'],
      },
      {
        id: 'default-light',
        name: 'default-light.json',
        builtIn: false,
        swatches: [],
        errors: ['"default-light" is a built-in theme id. Rename the file to use it.'],
      },
      {
        id: 'no-bg',
        name: 'no-bg.json',
        builtIn: false,
        swatches: [],
        errors: ['palette.background is required'],
      },
    ]);
    expect(await store.get('broken')).toBeNull();
  });

  it('uses the file name as the id and warns when the file says otherwise', async () => {
    write('renamed.json', JSON.stringify({ ...mine, roles: { bogus: '#000' } }));
    const entry = (await store.list()).find((e) => e.id === 'renamed');
    expect(entry?.name).toBe('Mine');
    expect(entry?.errors).toEqual([
      'roles.bogus: unknown role ignored',
      'id "mine" differs from the file name; using "renamed"',
    ]);
    expect((await store.get('renamed'))?.id).toBe('renamed');
  });

  it('renames in place and keeps the id', async () => {
    await store.save(mine);
    const r = await store.rename('mine', '  Mine Two ');
    expect(r.data?.name).toBe('Mine Two');
    expect(r.data?.id).toBe('mine');
    expect(fs.readdirSync(dir)).toEqual(['mine.json']);
    expect((await store.rename('default-dark', 'x')).success).toBe(false);
    expect((await store.rename('missing', 'x')).error).toBe('Theme not found');
  });

  it('deletes custom themes only', async () => {
    await store.save(mine);
    expect(await store.delete('mine')).toEqual({ success: true, data: null });
    expect(fs.readdirSync(dir)).toEqual([]);
    expect((await store.delete('dracula-classic')).success).toBe(false);
    expect((await store.delete('mine')).success).toBe(false);
  });

  it('duplicates following the palette (drops pins) or exactly', async () => {
    const follow = await store.duplicate('default-dark', 'My Dark', 'follow-palette');
    expect(follow.data?.id).toBe('my-dark');
    const followRoles = Object.keys(follow.data?.roles ?? {});
    expect(followRoles.some((k) => k.startsWith('--'))).toBe(false);
    expect(followRoles).toContain('ansi.black');

    const exact = await store.duplicate('default-dark', 'My Dark', 'exact');
    expect(exact.data?.id).toBe('my-dark-2');
    expect(exact.data?.roles).toEqual((await store.get('default-dark'))?.roles);

    const copyOfCopy = await store.duplicate('my-dark', 'Default Dark', 'exact');
    expect(copyOfCopy.data?.id).toBe('default-dark-2');
    expect((await store.duplicate('missing', 'x', 'exact')).error).toBe('Theme not found');
  });

  it('imports VS Code text under a fresh id', async () => {
    const text =
      '{ "name": "Mine", "colors": { "editor.background": "#000000", "editor.foreground": "#ffffff", }, }';
    await store.save(mine);
    const r = await store.importText(text);
    expect(r.ok && r.theme.id).toBe('mine-2');
    expect(fs.existsSync(path.join(dir, 'mine-2.json'))).toBe(true);
    expect(await store.importText('{"hello": 1}')).toEqual({
      ok: false,
      errors: ['Not a theme file.'],
      warnings: [],
    });
  });

  it('exports native JSON to a chosen path', async () => {
    const out = path.join(path.dirname(dir), 'out.json');
    expect(await store.exportTo('dracula-classic', out)).toEqual({ success: true, data: out });
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).name).toBe('Dracula Classic');
  });

  it('reports a burst of folder changes once', async () => {
    const onChange = vi.fn();
    expect(store.watch(onChange)).toBe(true);
    await settle(50);
    await store.save(mine);
    await store.save({ ...mine, name: 'Again' });
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 2000 });
    await settle(300);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores non-JSON files in the folder', async () => {
    const onChange = vi.fn();
    store.watch(onChange);
    await settle(50);
    write('notes.txt', 'x');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/main/services/infrastructure/ThemeStore.test.ts`
Expected: FAIL, `ThemeStore` cannot be resolved.

- [ ] **Step 3: Add `ThemeDuplicateMode` to `src/shared/theme/types.ts`**

Append:

```ts
/** follow-palette drops pinned `--` variables; exact keeps everything */
export type ThemeDuplicateMode = 'follow-palette' | 'exact';
```

- [ ] **Step 4: Create `src/main/services/infrastructure/ThemeStore.ts`**

```ts
/**
 * ThemeStore - custom theme files in ~/.claude/claude-devtools-themes/<id>.json.
 *
 * The file name is the theme id. Built-in ids are reserved. Files that can't be read
 * or parsed are listed with their errors and never throw. Writes are atomic
 * (temp file, then rename), and a debounced folder watcher reports changes.
 */

import { BUILTIN_THEME_IDS, getBuiltinTheme, isBuiltinThemeId } from '@shared/theme/builtins';
import { slugifyThemeId, THEME_ID_RE } from '@shared/theme/ids';
import { importThemeText, type ThemeImportResult } from '@shared/theme/importTheme';
import { parseThemeFile } from '@shared/theme/schema';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';

export const THEMES_DIR = path.join(os.homedir(), '.claude', 'claude-devtools-themes');
export const THEME_WATCH_DEBOUNCE_MS = 100;
export const MAX_THEME_FILE_BYTES = 2 * 1024 * 1024;
const NAME_MAX = 100;

export interface ThemeOpResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

interface LoadedFile {
  id: string;
  theme?: ThemeFile;
  /** Errors and warnings, shown together in the picker */
  problems: string[];
}

const ok = <T>(data: T): ThemeOpResult<T> => ({ success: true, data });
const fail = <T>(error: string): ThemeOpResult<T> => ({ success: false, error });

function compareNames(a: ThemeListEntry, b: ThemeListEntry): number {
  return a.name.localeCompare(b.name);
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= NAME_MAX ? trimmed : null;
}

export class ThemeStore {
  private watcher: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly dir: string = THEMES_DIR) {}

  get directory(): string {
    return this.dir;
  }

  /** Built-ins first, in their fixed order, then custom themes by name */
  async list(): Promise<ThemeListEntry[]> {
    const builtins = BUILTIN_THEME_IDS.map((id) => summarizeTheme(getBuiltinTheme(id)!, true));
    const custom = (await this.readAll()).map((file) =>
      file.theme
        ? summarizeTheme(file.theme, false, file.problems)
        : {
            id: file.id,
            name: `${file.id}.json`,
            builtIn: false,
            swatches: [],
            errors: file.problems,
          }
    );
    return [...builtins, ...custom.sort(compareNames)];
  }

  async get(id: string): Promise<ThemeFile | null> {
    const builtin = getBuiltinTheme(id);
    if (builtin) return builtin;
    if (!THEME_ID_RE.test(id)) return null;
    return (await this.load(id)).theme ?? null;
  }

  /** Validates and writes a custom theme. The id comes from the theme, or a slug of its name. */
  async save(input: unknown): Promise<ThemeOpResult<ThemeFile>> {
    const parsed = parseThemeFile(input);
    if (!parsed.theme || parsed.errors.length > 0) {
      return fail(parsed.errors.join('; ') || 'Invalid theme');
    }
    if (isBuiltinThemeId(parsed.theme.id)) {
      return fail(`"${parsed.theme.id}" is a built-in theme and can't be overwritten`);
    }
    return this.write(parsed.theme);
  }

  async delete(id: string): Promise<ThemeOpResult<null>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be deleted`);
    if (!THEME_ID_RE.test(id)) return fail('Invalid theme id');
    try {
      await fs.promises.unlink(this.fileFor(id));
      return ok(null);
    } catch (error) {
      return fail(`Could not delete theme: ${getErrorMessage(error)}`);
    }
  }

  /** Changes the display name only. The id and file name stay the same. */
  async rename(id: string, name: string): Promise<ThemeOpResult<ThemeFile>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be renamed`);
    const newName = cleanName(name);
    if (!newName) return fail(`Name must be 1 to ${NAME_MAX} characters`);
    const theme = THEME_ID_RE.test(id) ? (await this.load(id)).theme : undefined;
    if (!theme) return fail('Theme not found');
    return this.write({ ...theme, name: newName });
  }

  /**
   * Copies a theme under a new name and a fresh id.
   * follow-palette drops pinned `--` variables so palette edits reach every color.
   * exact keeps everything.
   */
  async duplicate(
    id: string,
    name: string,
    mode: ThemeDuplicateMode
  ): Promise<ThemeOpResult<ThemeFile>> {
    const newName = cleanName(name);
    if (!newName) return fail(`Name must be 1 to ${NAME_MAX} characters`);
    const source = await this.get(id);
    if (!source) return fail('Theme not found');
    const roles = Object.entries(source.roles ?? {}).filter(
      ([key]) => mode === 'exact' || !key.startsWith('--')
    );
    const copy: ThemeFile = {
      $schema: source.$schema,
      version: 1,
      id: slugifyThemeId(newName, await this.takenIds()),
      name: newName,
      palette: { ...source.palette },
      ...(roles.length > 0 ? { roles: Object.fromEntries(roles) } : {}),
      ...(source.regions ? { regions: structuredClone(source.regions) } : {}),
    };
    return this.write(copy);
  }

  /** Imports native or VS Code text as a new custom theme. */
  async importText(text: string): Promise<ThemeImportResult> {
    if (text.length > MAX_THEME_FILE_BYTES) {
      return { ok: false, errors: ['File is larger than 2 MB'], warnings: [] };
    }
    const result = importThemeText(text, await this.takenIds());
    if (!result.ok) return result;
    const written = await this.write(result.theme);
    if (!written.success) return { ok: false, errors: [written.error!], warnings: result.warnings };
    return result;
  }

  async importFile(filePath: string): Promise<ThemeImportResult> {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size > MAX_THEME_FILE_BYTES) {
        return { ok: false, errors: ['File is larger than 2 MB'], warnings: [] };
      }
      return await this.importText(await fs.promises.readFile(filePath, 'utf8'));
    } catch (error) {
      return {
        ok: false,
        errors: [`Could not read file: ${getErrorMessage(error)}`],
        warnings: [],
      };
    }
  }

  /** Writes a theme as native JSON to a path the user picked */
  async exportTo(id: string, filePath: string): Promise<ThemeOpResult<string>> {
    const theme = await this.get(id);
    if (!theme) return fail('Theme not found');
    try {
      await fs.promises.writeFile(filePath, JSON.stringify(theme, null, 2) + '\n', 'utf8');
      return ok(filePath);
    } catch (error) {
      return fail(`Could not write file: ${getErrorMessage(error)}`);
    }
  }

  /** Watches the folder. Bursts of changes are reported once. Returns false if it can't watch. */
  watch(onChange: () => void): boolean {
    this.unwatch();
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      this.watcher = fs.watch(this.dir, (_eventType, filename) => {
        if (filename && !filename.endsWith('.json')) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          onChange();
        }, THEME_WATCH_DEBOUNCE_MS);
      });
    } catch {
      this.watcher = null;
      return false;
    }
    this.watcher.on('error', () => this.unwatch());
    return true;
  }

  unwatch(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.watcher?.close();
    this.watcher = null;
  }

  // ---------------------------------------------------------------------------

  private fileFor(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }

  private async takenIds(): Promise<string[]> {
    return [...BUILTIN_THEME_IDS, ...(await this.readAll()).map((f) => f.id)];
  }

  private async readAll(): Promise<LoadedFile[]> {
    let names: string[];
    try {
      names = await fs.promises.readdir(this.dir);
    } catch {
      return [];
    }
    const ids = names
      .filter((n) => n.endsWith('.json'))
      .map((n) => n.slice(0, -'.json'.length))
      .sort(compareCodeUnits);
    return Promise.all(ids.map((id) => this.load(id)));
  }

  private async load(id: string): Promise<LoadedFile> {
    if (!THEME_ID_RE.test(id)) {
      return { id, problems: [`File name "${id}.json" is not a valid theme id (a-z, 0-9, -)`] };
    }
    if (isBuiltinThemeId(id)) {
      return { id, problems: [`"${id}" is a built-in theme id. Rename the file to use it.`] };
    }
    let json: unknown;
    try {
      const file = this.fileFor(id);
      const stat = await fs.promises.stat(file);
      if (stat.size > MAX_THEME_FILE_BYTES) return { id, problems: ['File is larger than 2 MB'] };
      json = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'not valid JSON' : getErrorMessage(error);
      return { id, problems: [`Could not read file: ${reason}`] };
    }
    const parsed = parseThemeFile(json, { id });
    const problems = [...parsed.errors, ...parsed.warnings];
    const fileId = isPlainObject(json) ? json.id : undefined;
    if (fileId !== undefined && fileId !== id) {
      problems.push(`id ${JSON.stringify(fileId)} differs from the file name; using "${id}"`);
    }
    return { id, theme: parsed.theme, problems };
  }

  private async write(theme: ThemeFile): Promise<ThemeOpResult<ThemeFile>> {
    const target = this.fileFor(theme.id);
    const temp = path.join(this.dir, `.${theme.id}.${process.pid}.${Date.now()}.tmp`);
    try {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.writeFile(temp, JSON.stringify(theme, null, 2) + '\n', 'utf8');
      await fs.promises.rename(temp, target);
      return ok(theme);
    } catch (error) {
      await fs.promises.rm(temp, { force: true }).catch(() => undefined);
      return fail(`Could not save theme: ${getErrorMessage(error)}`);
    }
  }
}
```

- [ ] **Step 5: Export it from the barrel**

In `src/main/services/infrastructure/index.ts`, add ` * - ThemeStore: Custom theme files and their folder watcher` to the header comment list, and insert between `export * from './SshHostResolver';` and `export * from './TriggerManager';`:

```ts
export * from './ThemeStore';
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm vitest run test/main/services/infrastructure/ThemeStore.test.ts`
Expected: PASS, 12 tests. Run it twice more; the two watcher tests use real fs events and must not flake.

- [ ] **Step 7: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/main/services/infrastructure/ThemeStore.ts src/main/services/infrastructure/index.ts src/shared/theme/types.ts test/main/services/infrastructure/ThemeStore.test.ts && pnpm exec eslint src/main/services/infrastructure && pnpm typecheck`
Expected: clean.

```bash
git add src/shared/theme/types.ts src/main/services/infrastructure test/main/services/infrastructure/ThemeStore.test.ts
git commit -m "feat(theme): store custom themes in ~/.claude/claude-devtools-themes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: `themes` IPC domain, preload bridge and `ThemesAPI`

Integration: needs judgment.

**Files:**
- Create: `src/shared/types/themes.ts`
- Modify: `src/shared/types/index.ts`, `src/shared/types/api.ts`
- Modify: `src/preload/constants/ipcChannels.ts`, `src/preload/index.ts`
- Create: `src/main/ipc/themes.ts`
- Modify: `src/main/ipc/handlers.ts`
- Modify (docs): `src/main/ipc/CLAUDE.md`, `src/preload/CLAUDE.md`, `src/CLAUDE.md`
- Test: `test/main/ipc/themes.test.ts`

**Interfaces:**
- Consumes: `ThemeStore`, `ThemeOpResult` (Task 7); `ThemeImportResult` (Task 5); `ThemeFile`, `ThemeListEntry`, `ThemeDuplicateMode`.
- Produces: `interface ThemesAPI` (below) and `ElectronAPI.themes?: ThemesAPI`.
- Produces from `src/main/ipc/themes.ts`: `initializeThemeHandlers(themeStore?: ThemeStore): void`, `registerThemeHandlers(ipcMain: IpcMain): void` (also starts the watcher), `removeThemeHandlers(ipcMain: IpcMain): void` (also stops it), `parseThemeId(raw: unknown): string | null`, `parseDuplicateMode(raw: unknown): ThemeDuplicateMode | null`.
- Channels: `themes:list`, `themes:get`, `themes:save`, `themes:delete`, `themes:rename`, `themes:duplicate`, `themes:import-text`, `themes:import-file`, `themes:export-file`, and the event `themes:changed` (no payload; the renderer refetches).

Judgment points: the handler file follows `links.ts` (channel constants mirrored from preload, module-level state set by `initialize…`). `exportToFile` is the first use of `dialog.showSaveDialog`; it copies the focused-window pattern of `handleSelectFolders` in `src/main/ipc/config.ts`. `HttpAPIClient` is not touched: `themes` stays undefined in browser mode (see Decisions). If `handlers.ts` has changed since this plan was written, add the three calls next to the terminal ones.

- [ ] **Step 1: Write the failing test**

Create `test/main/ipc/themes.test.ts`:

```ts
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => ({
  windows: [] as { isDestroyed: () => boolean; webContents: { send: ReturnType<typeof vi.fn> } }[],
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
}));

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => electron.windows,
    getFocusedWindow: () => null,
  },
  dialog: { showOpenDialog: electron.showOpenDialog, showSaveDialog: electron.showSaveDialog },
}));

import {
  initializeThemeHandlers,
  parseDuplicateMode,
  parseThemeId,
  registerThemeHandlers,
  removeThemeHandlers,
} from '../../../src/main/ipc/themes';
import { ThemeStore } from '../../../src/main/services/infrastructure/ThemeStore';

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

describe('themes IPC', () => {
  let root: string;
  let handlers: Map<string, Handler>;
  const ipcMain = {
    handle: (channel: string, fn: Handler) => handlers.set(channel, fn),
    removeHandler: (channel: string) => handlers.delete(channel),
  };
  const call = (channel: string, ...args: unknown[]): Promise<unknown> =>
    handlers.get(channel)!({}, ...args);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'themes-ipc-'));
    handlers = new Map();
    electron.windows = [];
    initializeThemeHandlers(new ThemeStore(path.join(root, 'themes')));
    registerThemeHandlers(ipcMain as never);
  });

  afterEach(() => {
    removeThemeHandlers(ipcMain as never);
    fs.rmSync(root, { recursive: true, force: true });
    vi.mocked(console.warn).mockClear();
  });

  it('registers and removes every channel', () => {
    expect([...handlers.keys()].sort()).toEqual([
      'themes:delete',
      'themes:duplicate',
      'themes:export-file',
      'themes:get',
      'themes:import-file',
      'themes:import-text',
      'themes:list',
      'themes:rename',
      'themes:save',
    ]);
    removeThemeHandlers(ipcMain as never);
    expect(handlers.size).toBe(0);
  });

  it('validates parameters before touching the store', async () => {
    expect(await call('themes:get', '../etc/passwd')).toBeNull();
    expect(await call('themes:delete', 42)).toEqual({ success: false, error: 'Invalid theme id' });
    expect(await call('themes:rename', 'x', null)).toEqual({
      success: false,
      error: 'Invalid name',
    });
    expect(await call('themes:duplicate', 'default-dark', 'Copy', 'pins-only')).toEqual({
      success: false,
      error: 'Invalid duplicate mode',
    });
    expect(await call('themes:save', 'not an object')).toEqual({
      success: false,
      error: 'Invalid theme',
    });
    expect(await call('themes:import-text', 5)).toEqual({
      ok: false,
      errors: ['Theme text must be a string'],
      warnings: [],
    });
  });

  it('duplicates in both modes through IPC', async () => {
    const follow = (await call('themes:duplicate', 'default-dark', 'Copy', 'follow-palette')) as {
      data: { id: string; roles: Record<string, string> };
    };
    expect(follow.data.id).toBe('copy');
    expect(Object.keys(follow.data.roles).some((k) => k.startsWith('--'))).toBe(false);
    const exact = (await call('themes:duplicate', 'default-dark', 'Copy', 'exact')) as {
      data: { id: string; roles: Record<string, string> };
    };
    expect(exact.data.id).toBe('copy-2');
    expect(Object.keys(exact.data.roles).some((k) => k.startsWith('--'))).toBe(true);
  });

  it('returns null when the import dialog is cancelled', async () => {
    electron.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await call('themes:import-file')).toBeNull();
  });

  it('imports the picked file', async () => {
    const file = path.join(root, 'theme.jsonc');
    fs.writeFileSync(
      file,
      '{ "name": "Picked", "colors": { "editor.background": "#000", "editor.foreground": "#fff" } }'
    );
    electron.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [file] });
    const result = (await call('themes:import-file')) as { ok: boolean; theme: { id: string } };
    expect(result.ok).toBe(true);
    expect(result.theme.id).toBe('picked');
  });

  it('exports through the save dialog', async () => {
    const out = path.join(root, 'out.json');
    electron.showSaveDialog.mockResolvedValue({ canceled: false, filePath: out });
    expect(await call('themes:export-file', 'light-2026')).toEqual({ success: true, data: out });
    expect(electron.showSaveDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: 'light-2026.json' })
    );
    electron.showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' });
    expect(await call('themes:export-file', 'light-2026')).toEqual({ success: true, data: null });
  });

  it('sends themes:changed to every window when the folder changes', async () => {
    const send = vi.fn();
    electron.windows = [{ isDestroyed: () => false, webContents: { send } }];
    await new Promise((r) => setTimeout(r, 50));
    await call('themes:save', {
      name: 'Live',
      palette: { background: '#000000', foreground: '#ffffff' },
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('themes:changed'), { timeout: 2000 });
  });
});

describe('parameter parsers', () => {
  it('accept only valid ids and modes', () => {
    expect(parseThemeId('my-theme')).toBe('my-theme');
    expect(parseThemeId('My Theme')).toBeNull();
    expect(parseDuplicateMode('exact')).toBe('exact');
    expect(parseDuplicateMode('follow-palette')).toBe('follow-palette');
    expect(parseDuplicateMode('copy')).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/main/ipc/themes.test.ts`
Expected: FAIL, `src/main/ipc/themes` cannot be resolved.

- [ ] **Step 3: Create `src/shared/types/themes.ts`**

```ts
/**
 * Themes IPC API. Electron only: `window.electronAPI.themes` is undefined in browser mode,
 * where the renderer lists the bundled built-ins itself.
 */

import type { ThemeImportResult } from '../theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '../theme/types';

export interface ThemesAPI {
  /** Built-ins then custom themes, with swatches and per-file errors */
  list: () => Promise<ThemeListEntry[]>;
  /** A built-in or a usable custom theme; null when missing or unreadable */
  get: (id: string) => Promise<ThemeFile | null>;
  /** Writes a custom theme. Rejects built-in ids and invalid themes (throws). */
  save: (theme: ThemeFile) => Promise<ThemeFile>;
  delete: (id: string) => Promise<void>;
  /** Changes the display name only */
  rename: (id: string, name: string) => Promise<ThemeFile>;
  duplicate: (id: string, name: string, mode: ThemeDuplicateMode) => Promise<ThemeFile>;
  importFromText: (text: string) => Promise<ThemeImportResult>;
  /** Opens a file dialog. null when cancelled. */
  importFromFile: () => Promise<ThemeImportResult | null>;
  /** Opens a save dialog. Resolves to the written path, or null when cancelled. */
  exportToFile: (id: string) => Promise<string | null>;
  /** The themes folder changed. Returns an unsubscribe function. */
  onChange: (callback: () => void) => () => void;
}
```

In `src/shared/types/index.ts`, after `export type * from './linkProfiles';`, add:

```ts
export type * from './themes';
```

In `src/shared/types/api.ts`, add `import type { ThemesAPI } from './themes';` directly before `import type { WaterfallData } from './visualization';`, and at the end of `interface ElectronAPI`, after `terminal?: TerminalAPI;`, add:

```ts

  /** Custom theme files (Electron only; undefined in browser/HTTP mode, which uses built-ins) */
  themes?: ThemesAPI;
```

- [ ] **Step 4: Add the channels**

Append to `src/preload/constants/ipcChannels.ts`:

```ts
// =============================================================================
// Themes API Channels (custom theme files)
// =============================================================================

/** List built-in and custom themes */
export const THEMES_LIST = 'themes:list';

/** Get one theme file */
export const THEMES_GET = 'themes:get';

/** Save a custom theme */
export const THEMES_SAVE = 'themes:save';

/** Delete a custom theme */
export const THEMES_DELETE = 'themes:delete';

/** Rename a custom theme (display name only) */
export const THEMES_RENAME = 'themes:rename';

/** Duplicate a theme, following the palette or exactly */
export const THEMES_DUPLICATE = 'themes:duplicate';

/** Import theme text (native or VS Code) */
export const THEMES_IMPORT_TEXT = 'themes:import-text';

/** Import a theme file picked in an open dialog */
export const THEMES_IMPORT_FILE = 'themes:import-file';

/** Export a theme to a file picked in a save dialog */
export const THEMES_EXPORT_FILE = 'themes:export-file';

/** Event: the themes folder changed */
export const THEMES_CHANGED = 'themes:changed';
```

- [ ] **Step 5: Create `src/main/ipc/themes.ts`**

```ts
/**
 * IPC Handlers for custom theme files.
 *
 * Handlers:
 * - themes:list, themes:get: built-ins and files in ~/.claude/claude-devtools-themes/
 * - themes:save, themes:delete, themes:rename, themes:duplicate: custom themes only
 * - themes:import-text, themes:import-file: native or VS Code themes, saved under a fresh id
 * - themes:export-file: save dialog, writes native JSON
 * Event:
 * - themes:changed: the folder changed (debounced), sent to every window
 */

import { BUILTIN_THEMES } from '@shared/theme/builtins';
import { THEME_ID_RE } from '@shared/theme/ids';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';
import { BrowserWindow, dialog, type IpcMain, type IpcMainInvokeEvent } from 'electron';

import { type ThemeOpResult, ThemeStore } from '../services/infrastructure/ThemeStore';

import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';

const logger = createLogger('IPC:themes');

// Channel constants (mirrored in preload/constants/ipcChannels.ts)
const THEMES_LIST = 'themes:list';
const THEMES_GET = 'themes:get';
const THEMES_SAVE = 'themes:save';
const THEMES_DELETE = 'themes:delete';
const THEMES_RENAME = 'themes:rename';
const THEMES_DUPLICATE = 'themes:duplicate';
const THEMES_IMPORT_TEXT = 'themes:import-text';
const THEMES_IMPORT_FILE = 'themes:import-file';
const THEMES_EXPORT_FILE = 'themes:export-file';
const THEMES_CHANGED = 'themes:changed';

const THEME_FILE_FILTERS: Electron.FileFilter[] = [
  { name: 'Theme files', extensions: ['json', 'jsonc'] },
];

let store = new ThemeStore();

export function initializeThemeHandlers(themeStore: ThemeStore = new ThemeStore()): void {
  store = themeStore;
}

/** A theme id from the renderer, or null */
export function parseThemeId(raw: unknown): string | null {
  return typeof raw === 'string' && THEME_ID_RE.test(raw) ? raw : null;
}

export function parseDuplicateMode(raw: unknown): ThemeDuplicateMode | null {
  return raw === 'follow-palette' || raw === 'exact' ? raw : null;
}

const invalid = <T>(what: string): ThemeOpResult<T> => ({
  success: false,
  error: `Invalid ${what}`,
});

function broadcastChange(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      if (!win.isDestroyed()) win.webContents.send(THEMES_CHANGED);
    } catch (error) {
      logger.error('Error sending themes:changed:', error);
    }
  }
}

async function handleList(): Promise<ThemeListEntry[]> {
  try {
    return await store.list();
  } catch (error) {
    logger.error('Error in themes:list:', error);
    return BUILTIN_THEMES.map((t) => summarizeTheme(t, true));
  }
}

async function handleGet(_event: IpcMainInvokeEvent, id: unknown): Promise<ThemeFile | null> {
  const themeId = parseThemeId(id);
  if (!themeId) return null;
  try {
    return await store.get(themeId);
  } catch (error) {
    logger.error(`Error in themes:get for ${themeId}:`, error);
    return null;
  }
}

async function handleSave(
  _event: IpcMainInvokeEvent,
  theme: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  if (typeof theme !== 'object' || theme === null) return invalid('theme');
  try {
    return await store.save(theme);
  } catch (error) {
    logger.error('Error in themes:save:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleDelete(_event: IpcMainInvokeEvent, id: unknown): Promise<ThemeOpResult<null>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  try {
    return await store.delete(themeId);
  } catch (error) {
    logger.error('Error in themes:delete:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleRename(
  _event: IpcMainInvokeEvent,
  id: unknown,
  name: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  if (typeof name !== 'string') return invalid('name');
  try {
    return await store.rename(themeId, name);
  } catch (error) {
    logger.error('Error in themes:rename:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleDuplicate(
  _event: IpcMainInvokeEvent,
  id: unknown,
  name: unknown,
  mode: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  const themeId = parseThemeId(id);
  const duplicateMode = parseDuplicateMode(mode);
  if (!themeId) return invalid('theme id');
  if (typeof name !== 'string') return invalid('name');
  if (!duplicateMode) return invalid('duplicate mode');
  try {
    return await store.duplicate(themeId, name, duplicateMode);
  } catch (error) {
    logger.error('Error in themes:duplicate:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleImportText(
  _event: IpcMainInvokeEvent,
  text: unknown
): Promise<ThemeImportResult> {
  if (typeof text !== 'string') {
    return { ok: false, errors: ['Theme text must be a string'], warnings: [] };
  }
  try {
    return await store.importText(text);
  } catch (error) {
    logger.error('Error in themes:import-text:', error);
    return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
  }
}

async function handleImportFile(): Promise<ThemeImportResult | null> {
  try {
    const options: Electron.OpenDialogOptions = {
      title: 'Import Theme',
      buttonLabel: 'Import',
      properties: ['openFile'],
      filters: THEME_FILE_FILTERS,
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showOpenDialog(focused, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return await store.importFile(result.filePaths[0]);
  } catch (error) {
    logger.error('Error in themes:import-file:', error);
    return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
  }
}

async function handleExportFile(
  _event: IpcMainInvokeEvent,
  id: unknown
): Promise<ThemeOpResult<string | null>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  try {
    const options: Electron.SaveDialogOptions = {
      title: 'Export Theme',
      buttonLabel: 'Export',
      defaultPath: `${themeId}.json`,
      filters: THEME_FILE_FILTERS,
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showSaveDialog(focused, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { success: true, data: null };
    return await store.exportTo(themeId, result.filePath);
  } catch (error) {
    logger.error('Error in themes:export-file:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

export function registerThemeHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(THEMES_LIST, handleList);
  ipcMain.handle(THEMES_GET, handleGet);
  ipcMain.handle(THEMES_SAVE, handleSave);
  ipcMain.handle(THEMES_DELETE, handleDelete);
  ipcMain.handle(THEMES_RENAME, handleRename);
  ipcMain.handle(THEMES_DUPLICATE, handleDuplicate);
  ipcMain.handle(THEMES_IMPORT_TEXT, handleImportText);
  ipcMain.handle(THEMES_IMPORT_FILE, handleImportFile);
  ipcMain.handle(THEMES_EXPORT_FILE, handleExportFile);
  if (!store.watch(broadcastChange)) {
    logger.warn(`Could not watch themes folder: ${store.directory}`);
  }
  logger.info('Theme handlers registered');
}

export function removeThemeHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(THEMES_LIST);
  ipcMain.removeHandler(THEMES_GET);
  ipcMain.removeHandler(THEMES_SAVE);
  ipcMain.removeHandler(THEMES_DELETE);
  ipcMain.removeHandler(THEMES_RENAME);
  ipcMain.removeHandler(THEMES_DUPLICATE);
  ipcMain.removeHandler(THEMES_IMPORT_TEXT);
  ipcMain.removeHandler(THEMES_IMPORT_FILE);
  ipcMain.removeHandler(THEMES_EXPORT_FILE);
  store.unwatch();
  logger.info('Theme handlers removed');
}
```

- [ ] **Step 6: Register the domain in `src/main/ipc/handlers.ts`**

Add ` * - themes.ts: Custom theme files, import and export` to the header list after the `ssh.ts` line. After `import { registerTerminalHandlers, removeTerminalHandlers } from './terminal';` add:

```ts
import { initializeThemeHandlers, registerThemeHandlers, removeThemeHandlers } from './themes';
```

In `initializeIpcHandlers`, after the `initializeConfigHandlers({ ... });` call add `initializeThemeHandlers();`; after `registerTerminalHandlers(ipcMain);` add `registerThemeHandlers(ipcMain);`. In `removeIpcHandlers`, after `removeTerminalHandlers(ipcMain);` add `removeThemeHandlers(ipcMain);`.

- [ ] **Step 7: Add the preload bridge in `src/preload/index.ts`**

In the first `import { … } from './constants/ipcChannels';` block, insert after `TERMINAL_WRITE,`:

```ts
  THEMES_CHANGED,
  THEMES_DELETE,
  THEMES_DUPLICATE,
  THEMES_EXPORT_FILE,
  THEMES_GET,
  THEMES_IMPORT_FILE,
  THEMES_IMPORT_TEXT,
  THEMES_LIST,
  THEMES_RENAME,
  THEMES_SAVE,
```

Directly before `import type { AgentCommand, … } from '@shared/types';` add:

```ts
import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';
```

In `const electronAPI: ElectronAPI = { … }`, directly before `// Window controls (when title bar is hidden, e.g. Windows / Linux)`, add:

```ts
  // Themes: custom theme files in ~/.claude/claude-devtools-themes/
  themes: {
    list: () => ipcRenderer.invoke(THEMES_LIST) as Promise<ThemeListEntry[]>,
    get: (id: string) => ipcRenderer.invoke(THEMES_GET, id) as Promise<ThemeFile | null>,
    save: (theme: ThemeFile) => invokeIpcWithResult<ThemeFile>(THEMES_SAVE, theme),
    delete: async (id: string): Promise<void> => {
      await invokeIpcWithResult<null>(THEMES_DELETE, id);
    },
    rename: (id: string, name: string) => invokeIpcWithResult<ThemeFile>(THEMES_RENAME, id, name),
    duplicate: (id: string, name: string, mode: ThemeDuplicateMode) =>
      invokeIpcWithResult<ThemeFile>(THEMES_DUPLICATE, id, name, mode),
    importFromText: (text: string) =>
      ipcRenderer.invoke(THEMES_IMPORT_TEXT, text) as Promise<ThemeImportResult>,
    importFromFile: () =>
      ipcRenderer.invoke(THEMES_IMPORT_FILE) as Promise<ThemeImportResult | null>,
    exportToFile: (id: string) => invokeIpcWithResult<string | null>(THEMES_EXPORT_FILE, id),
    onChange: (callback: () => void): (() => void) => {
      const listener = (): void => callback();
      ipcRenderer.on(THEMES_CHANGED, listener);
      return (): void => {
        ipcRenderer.removeListener(THEMES_CHANGED, listener);
      };
    },
  },

```

- [ ] **Step 8: Update the docs that list IPC domains**

- `src/main/ipc/CLAUDE.md`: add `├── themes.ts            # Custom theme files: list, save, import/export, folder watcher` to the Structure tree.
- `src/preload/CLAUDE.md`: add this section after "### Config API":

```markdown
### Themes API (Electron only; undefined in browser mode)
- `themes.{list,get,save,delete,rename,duplicate}` - Built-in and custom theme files
- `themes.{importFromText,importFromFile,exportToFile}` - Native or VS Code import, native export
- `themes.onChange()` - Themes folder watcher events
```

- `src/CLAUDE.md`: add this row to the IPC table:

```markdown
| Themes | 10 | `themes.list()`, `themes.importFromFile()`, `themes.onChange()` (optional, Electron only) |
```

- [ ] **Step 9: Run the tests to verify they pass**

Run: `pnpm vitest run test/main/ipc/themes.test.ts test/main/ipc`
Expected: PASS, 0 failed.

- [ ] **Step 10: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/main/ipc/themes.ts src/main/ipc/handlers.ts src/preload/index.ts src/preload/constants/ipcChannels.ts src/shared/types/themes.ts src/shared/types/api.ts src/shared/types/index.ts test/main/ipc/themes.test.ts && pnpm exec eslint src/main/ipc src/preload src/shared/types && pnpm typecheck`
Expected: clean. (Prettier also reflows one existing `fileViewer.unwatch` line in `src/preload/index.ts`; keep it.)

```bash
git add src/main/ipc src/preload src/shared/types src/CLAUDE.md test/main/ipc/themes.test.ts
git commit -m "feat(theme): themes IPC domain with import, export and change events

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Renderer themes slice

Complete code given.

**Files:**
- Create: `src/renderer/store/slices/themeSlice.ts`
- Modify: `src/renderer/store/types.ts`, `src/renderer/store/index.ts`
- Modify: `test/mocks/electronAPI.ts`, `test/renderer/store/storeTestUtils.ts`
- Test: `test/renderer/store/themeSlice.test.ts`

**Interfaces:**
- Consumes: `api.themes?: ThemesAPI` (Task 8), `BUILTIN_THEMES`, `summarizeTheme` (Task 6).
- Produces `ThemeSlice`:
  - `themeList: ThemeListEntry[]` (built-ins until the first fetch)
  - `customThemes: ThemeFile[]`
  - `themesLoading: boolean`, `themesLoaded: boolean`, `themesError: string | null`
  - `activeThemeIsDark: boolean` (initially `data-appearance !== 'light'`)
  - `fetchThemes(): Promise<void>`, `importThemeFromFile(): Promise<ThemeImportResult | null>`, `setActiveThemeIsDark(isDark: boolean): void`
- Produces: `initializeNotificationListeners()` fetches themes once and refetches on `api.themes.onChange`.

`fetchThemes` calls `list()`, then `get(id)` for each custom entry with swatches (usable files only). In browser mode it lists the built-ins and marks itself loaded.

- [ ] **Step 1: Add `themes` to the mock API**

In `test/mocks/electronAPI.ts`, add to `interface MockElectronAPI`, directly before `notifications: {`:

```ts
  themes: {
    list: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    rename: ReturnType<typeof vi.fn>;
    duplicate: ReturnType<typeof vi.fn>;
    importFromText: ReturnType<typeof vi.fn>;
    importFromFile: ReturnType<typeof vi.fn>;
    exportToFile: ReturnType<typeof vi.fn>;
    onChange: ReturnType<typeof vi.fn>;
  };
```

and to the object returned by `createMockElectronAPI()`, directly before `notifications: {`:

```ts
    themes: {
      list: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
      rename: vi.fn(),
      duplicate: vi.fn(),
      importFromText: vi.fn(),
      importFromFile: vi.fn().mockResolvedValue(null),
      exportToFile: vi.fn().mockResolvedValue(null),
      onChange: vi.fn().mockReturnValue(() => undefined),
    },
```

In `test/renderer/store/storeTestUtils.ts`, add `import { createThemeSlice } from '../../../src/renderer/store/slices/themeSlice';` after the `tabUISlice` import, and `...createThemeSlice(...args),` after `...createLinkSlice(...args),`.

- [ ] **Step 2: Write the failing test**

Create `test/renderer/store/themeSlice.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installMockElectronAPI, type MockElectronAPI } from '../../mocks/electronAPI';

import { createTestStore, type TestStore } from './storeTestUtils';

import type { ThemeFile, ThemeListEntry } from '../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

const LIST: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416'] },
  { id: 'mine', name: 'Mine', builtIn: false, swatches: ['#101010'] },
  {
    id: 'broken',
    name: 'broken.json',
    builtIn: false,
    swatches: [],
    errors: ['Could not read file: not valid JSON'],
  },
];

describe('themeSlice', () => {
  let store: TestStore;
  let mockAPI: MockElectronAPI;

  beforeEach(() => {
    mockAPI = installMockElectronAPI();
    store = createTestStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts with the built-ins and not loaded', () => {
    const s = store.getState();
    expect(s.themeList.map((e) => e.id)).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
    expect(s.themesLoaded).toBe(false);
    expect(s.customThemes).toEqual([]);
  });

  it('loads the list and fetches only usable custom files', async () => {
    mockAPI.themes.list.mockResolvedValue(LIST);
    mockAPI.themes.get.mockResolvedValue(mine);
    await store.getState().fetchThemes();
    const s = store.getState();
    expect(mockAPI.themes.get).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.get).toHaveBeenCalledWith('mine');
    expect(s.themeList).toEqual(LIST);
    expect(s.customThemes).toEqual([mine]);
    expect(s.themesLoaded).toBe(true);
    expect(s.themesLoading).toBe(false);
    expect(s.themesError).toBeNull();
  });

  it('keeps the old list and records the error when loading fails', async () => {
    mockAPI.themes.list.mockRejectedValue(new Error('boom'));
    await store.getState().fetchThemes();
    const s = store.getState();
    expect(s.themesError).toBe('boom');
    expect(s.themesLoaded).toBe(true);
    expect(s.themeList).toHaveLength(5);
    expect(console.error).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockClear();
  });

  it('turns an import failure into errors', async () => {
    mockAPI.themes.importFromFile.mockRejectedValue(new Error('dialog failed'));
    expect(await store.getState().importThemeFromFile()).toEqual({
      ok: false,
      errors: ['dialog failed'],
      warnings: [],
    });
  });
});

describe('themeSlice in browser mode', () => {
  it('lists built-ins only and counts as loaded', async () => {
    const mockAPI = installMockElectronAPI() as unknown as { themes?: unknown };
    delete mockAPI.themes;
    const store = createTestStore();
    await store.getState().fetchThemes();
    expect(store.getState().themesLoaded).toBe(true);
    expect(store.getState().themeList).toHaveLength(5);
    expect(await store.getState().importThemeFromFile()).toBeNull();
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm vitest run test/renderer/store/themeSlice.test.ts`
Expected: FAIL, `slices/themeSlice` cannot be resolved (from `storeTestUtils.ts`).

- [ ] **Step 4: Create `src/renderer/store/slices/themeSlice.ts`**

```ts
/**
 * Theme slice - the theme list and custom theme files from main.
 *
 * In browser mode `api.themes` is undefined and only the bundled built-ins are listed.
 * `activeThemeIsDark` is set by useApplyTheme, so Mermaid and other readers don't
 * resolve the theme themselves.
 */

import { api } from '@renderer/api';
import { BUILTIN_THEMES } from '@shared/theme/builtins';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';

import type { AppState } from '../types';
import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeFile, ThemeListEntry } from '@shared/theme/types';
import type { StateCreator } from 'zustand';

const logger = createLogger('Store:themes');

export interface ThemeSlice {
  /** Built-ins first, then custom themes, with swatches and file errors */
  themeList: ThemeListEntry[];
  /** Usable custom theme files, used to resolve the active theme */
  customThemes: ThemeFile[];
  themesLoading: boolean;
  /** True once the first fetch finished (or failed), so a custom active theme can be applied */
  themesLoaded: boolean;
  themesError: string | null;
  /** Light/dark hint of the applied theme */
  activeThemeIsDark: boolean;

  fetchThemes: () => Promise<void>;
  /** Opens the file dialog. null when cancelled or in browser mode. */
  importThemeFromFile: () => Promise<ThemeImportResult | null>;
  setActiveThemeIsDark: (isDark: boolean) => void;
}

function builtinEntries(): ThemeListEntry[] {
  return BUILTIN_THEMES.map((t) => summarizeTheme(t, true));
}

/** The first-paint script sets data-appearance before React loads */
function initialIsDark(): boolean {
  return typeof document === 'undefined' || document.documentElement.dataset.appearance !== 'light';
}

export const createThemeSlice: StateCreator<AppState, [], [], ThemeSlice> = (set) => ({
  themeList: builtinEntries(),
  customThemes: [],
  themesLoading: false,
  themesLoaded: false,
  themesError: null,
  activeThemeIsDark: initialIsDark(),

  fetchThemes: async () => {
    const themes = api.themes;
    if (!themes) {
      set({ themeList: builtinEntries(), customThemes: [], themesLoaded: true, themesError: null });
      return;
    }
    set({ themesLoading: true });
    try {
      const list = await themes.list();
      const usable = list.filter((e) => !e.builtIn && e.swatches.length > 0);
      const files = await Promise.all(usable.map((e) => themes.get(e.id)));
      set({
        themeList: list,
        customThemes: files.filter((t): t is ThemeFile => t !== null),
        themesLoading: false,
        themesLoaded: true,
        themesError: null,
      });
    } catch (error) {
      logger.error('Failed to load themes:', error);
      set({ themesLoading: false, themesLoaded: true, themesError: getErrorMessage(error) });
    }
  },

  importThemeFromFile: async () => {
    if (!api.themes) return null;
    try {
      return await api.themes.importFromFile();
    } catch (error) {
      return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
    }
  },

  setActiveThemeIsDark: (isDark) => set({ activeThemeIsDark: isDark }),
});
```

- [ ] **Step 5: Wire the slice into the store**

In `src/renderer/store/types.ts`, add `import type { ThemeSlice } from './slices/themeSlice';` after the `TabUISlice` import, and change the end of `AppState` from `  LinkSlice;` to:

```ts
  LinkSlice &
  ThemeSlice;
```

In `src/renderer/store/index.ts`, add `import { createThemeSlice } from './slices/themeSlice';` after the `tabUISlice` import, add `...createThemeSlice(...args),` after `...createLinkSlice(...args),`, and in `initializeNotificationListeners()` insert directly before `// Return cleanup function`:

```ts
  // Load themes now, and again whenever the themes folder changes
  void useStore.getState().fetchThemes();
  if (api.themes?.onChange) {
    const cleanup = api.themes.onChange(() => {
      void useStore.getState().fetchThemes();
    });
    if (typeof cleanup === 'function') {
      cleanupFns.push(cleanup);
    }
  }

```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/store`
Expected: PASS, 0 failed.

- [ ] **Step 7: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/renderer/store test/renderer/store test/mocks/electronAPI.ts && pnpm exec eslint src/renderer/store && pnpm typecheck`
Expected: clean.

```bash
git add src/renderer/store test/renderer/store test/mocks/electronAPI.ts
git commit -m "feat(theme): renderer themes slice refreshed by folder changes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 10: Resolve custom themes in `useTheme` and `useApplyTheme`

Integration: needs judgment.

**Files:**
- Replace: `src/renderer/hooks/useTheme.ts`
- Check (no change expected): `src/renderer/components/chat/viewers/MermaidViewer.tsx`
- Replace: `test/renderer/hooks/useTheme.test.ts`

**Interfaces:**
- Consumes: `findTheme`, `isBuiltinThemeId` (Task 6), `customThemes`, `themesLoaded`, `activeThemeIsDark`, `setActiveThemeIsDark` (Task 9), `applyThemeCss`, `THEME_STYLE_ID`.
- Produces:
  - `isThemeReady(themeId: string, configLoaded: boolean, themesLoaded: boolean): boolean`
  - `syncTheme(theme: ThemeFile, ready: boolean, hasApplied: boolean, doc?: Document): { applied: boolean; transitioning: boolean; isDark: boolean }` (signature changes from Plan 1: it takes the theme file, not an id)
  - `useTheme(): { themeId: string; isDark: boolean }` reads `isDark` from the store; nothing is resolved per caller.
  - `useApplyTheme()` unchanged for callers.

Behaviour kept from Plan 1: nothing is written until config has loaded, and the first apply has no transition. New: a custom active id also waits for `themesLoaded`; a refetch that produces the same CSS neither transitions nor flickers (`transitioning` is true only when the CSS text actually changes); after each apply the store's `activeThemeIsDark` is updated.

Judgment points: `MermaidViewer` keeps `const { isDark } = useTheme();`, which now reads the store, so no edit is needed; confirm with `grep -rn "useTheme\b\|resolveThemeById" src/renderer` that no other caller resolves themes per instance (the terminal observes `data-theme-rev` and is unaffected). If `useApplyTheme` is ever mounted twice, the shared `hasAppliedRef` logic is per mount, as in Plan 1.

- [ ] **Step 1: Write the failing test**

Replace `test/renderer/hooks/useTheme.test.ts` with:

```ts
import { beforeEach, describe, expect, it } from 'vitest';

import { isThemeReady, syncTheme } from '../../../src/renderer/hooks/useTheme';
import { THEME_CSS_CACHE_KEY, THEME_STYLE_ID } from '../../../src/renderer/utils/applyTheme';
import { findTheme, resolveThemeById } from '../../../src/shared/theme/builtins';
import { buildThemeCss } from '../../../src/shared/theme/resolve';

import type { ThemeFile } from '../../../src/shared/theme/types';

const css = (id: string): string => buildThemeCss(resolveThemeById(id));

const custom: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#fefefe', foreground: '#111111' },
};

describe('isThemeReady', () => {
  it('waits for config, and for the theme list when the id is not a built-in', () => {
    expect(isThemeReady('default-light', false, true)).toBe(false);
    expect(isThemeReady('default-light', true, false)).toBe(true);
    expect(isThemeReady('mine', true, false)).toBe(false);
    expect(isThemeReady('mine', true, true)).toBe(true);
  });
});

describe('syncTheme', () => {
  beforeEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
    document.body.classList.remove('theme-transitioning');
    localStorage.clear();
  });

  it('writes nothing until ready', () => {
    const r = syncTheme(findTheme('default-dark'), false, false);
    expect(r).toEqual({ applied: false, transitioning: false, isDark: true });
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull();
    expect(localStorage.getItem(THEME_CSS_CACHE_KEY)).toBeNull();
  });

  it('applies default-light and reports a light background', () => {
    const r = syncTheme(findTheme('default-light'), true, false);
    expect(r).toEqual({ applied: true, transitioning: false, isDark: false });
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-light'));
  });

  it('applies a custom theme found in the custom list', () => {
    syncTheme(findTheme('mine', [custom]), true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toContain(
      '--color-surface: #fefefe;'
    );
    expect(document.documentElement.dataset.appearance).toBe('light');
  });

  it('falls back to Default Dark for unknown ids', () => {
    syncTheme(findTheme('no-such-theme', [custom]), true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-dark'));
  });

  it('transitions only on a real change after the first apply', () => {
    expect(syncTheme(findTheme('default-light'), true, false).transitioning).toBe(false);
    expect(syncTheme(findTheme('default-light'), true, true).transitioning).toBe(false);
    expect(document.body.classList.contains('theme-transitioning')).toBe(false);
    expect(syncTheme(findTheme('dracula-classic'), true, true).transitioning).toBe(true);
    expect(document.body.classList.contains('theme-transitioning')).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/renderer/hooks/useTheme.test.ts`
Expected: FAIL. `isThemeReady` is not exported, and `syncTheme` still expects an id.

- [ ] **Step 3: Replace `src/renderer/hooks/useTheme.ts`**

```ts
import { useEffect, useMemo, useRef } from 'react';

import { DEFAULT_THEME_ID, findTheme, isBuiltinThemeId } from '@shared/theme/builtins';
import { buildThemeCss, resolveTheme } from '@shared/theme/resolve';
import { useShallow } from 'zustand/react/shallow';

import { useStore } from '../store';
import { applyThemeCss, THEME_STYLE_ID } from '../utils/applyTheme';

import type { ThemeFile } from '@shared/theme/types';

const TRANSITION_MS = 250;

function useActiveThemeId(): string {
  return useStore((s) => {
    const id: unknown = s.appConfig?.appearance?.themeId;
    return typeof id === 'string' ? id : DEFAULT_THEME_ID;
  });
}

/**
 * Whether the active theme can be applied. Config must have loaded. A custom theme also
 * needs the theme list, or the app would paint Default Dark, cache it, then switch.
 */
export function isThemeReady(
  themeId: string,
  configLoaded: boolean,
  themesLoaded: boolean
): boolean {
  return configLoaded && (themesLoaded || isBuiltinThemeId(themeId));
}

/**
 * Apply a theme to the document once it is ready. `transitioning` is true only for a
 * real change after the first apply. Before it is ready nothing is written, so the
 * first-paint cache stays intact.
 */
export function syncTheme(
  theme: ThemeFile,
  ready: boolean,
  hasApplied: boolean,
  doc: Document = document
): { applied: boolean; transitioning: boolean; isDark: boolean } {
  const resolved = resolveTheme(theme);
  if (!ready) return { applied: false, transitioning: false, isDark: resolved.isDarkBackground };
  const css = buildThemeCss(resolved);
  const changed = doc.getElementById(THEME_STYLE_ID)?.textContent !== css;
  const transitioning = hasApplied && changed;
  if (transitioning) doc.body.classList.add('theme-transitioning');
  applyThemeCss(css, resolved.isDarkBackground, doc);
  return { applied: true, transitioning, isDark: resolved.isDarkBackground };
}

/** Read the active theme id and its light/dark hint. Cheap: nothing is resolved here. */
export function useTheme(): { themeId: string; isDark: boolean } {
  const themeId = useActiveThemeId();
  const isDark = useStore((s) => s.activeThemeIsDark);
  return { themeId, isDark };
}

/** Apply the active theme to the document. Call once, in App. */
export function useApplyTheme(): void {
  const { appConfig, fetchConfig, customThemes, themesLoaded, setActiveThemeIsDark } = useStore(
    useShallow((s) => ({
      appConfig: s.appConfig,
      fetchConfig: s.fetchConfig,
      customThemes: s.customThemes,
      themesLoaded: s.themesLoaded,
      setActiveThemeIsDark: s.setActiveThemeIsDark,
    }))
  );
  const themeId = useActiveThemeId();

  useEffect(() => {
    if (!appConfig) void fetchConfig();
  }, [appConfig, fetchConfig]);

  const theme = useMemo(() => findTheme(themeId, customThemes), [themeId, customThemes]);
  const ready = isThemeReady(themeId, appConfig !== null, themesLoaded);
  const hasAppliedRef = useRef(false);

  useEffect(() => {
    const result = syncTheme(theme, ready, hasAppliedRef.current);
    if (!result.applied) return;
    hasAppliedRef.current = true;
    setActiveThemeIsDark(result.isDark);
    if (!result.transitioning) return;
    const timer = setTimeout(
      () => document.body.classList.remove('theme-transitioning'),
      TRANSITION_MS
    );
    return () => clearTimeout(timer);
  }, [theme, ready, setActiveThemeIsDark]);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer`
Expected: PASS, 0 failed.

- [ ] **Step 5: Confirm the `isDark` readers**

Run: `grep -rn "useTheme()\|resolveThemeById" src/renderer`
Expected: `MermaidViewer.tsx` (`useTheme()`) and nothing that calls `resolveThemeById`.

- [ ] **Step 6: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/renderer/hooks/useTheme.ts test/renderer/hooks/useTheme.test.ts && pnpm exec eslint src/renderer/hooks && pnpm typecheck`
Expected: clean.

```bash
git add src/renderer/hooks/useTheme.ts test/renderer/hooks/useTheme.test.ts
git commit -m "feat(theme): apply custom themes and share the light/dark hint via the store

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Versioned first-paint cache and splash colors

Complete code given.

**Files:**
- Modify: `src/renderer/utils/applyTheme.ts`
- Modify: `src/renderer/hooks/useTheme.ts` (pass splash colors)
- Modify: `src/renderer/index.html` (inline script)
- Test: `test/renderer/utils/applyTheme.test.ts`

**Interfaces:**
- Consumes: `syncTheme` (Task 10).
- Produces: `THEME_CACHE_VERSION = 1`, `interface ThemeSplash { bg: string; text: string; logo: string }`, `interface ThemeCacheEntry { v: 1; css: string; appearance: 'dark' | 'light'; splash?: ThemeSplash }`, `splashColors(themeId: string, vars: Record<string, string>): ThemeSplash | undefined`, and `applyThemeCss(css, isDarkBackground, doc?, splash?)`.

The splash is small enough to include. Default Dark and Default Light get no `splash`, so `index.html`'s own gradient and its `data-appearance='light'` rules show exactly as today. Other themes get a flat splash from three resolved variables, each checked as plain `#rrggbb` in TypeScript and again in the inline script, so nothing but a hex color reaches the splash CSS. The splash rules use `:root:root` and are appended after the head `<style>`, so they beat `:root[data-appearance='light'] #splash` on order at equal specificity.

- [ ] **Step 1: Write the failing tests**

In `test/renderer/utils/applyTheme.test.ts`, change the import from `applyTheme` to:

```ts
import {
  applyThemeCss,
  splashColors,
  THEME_CSS_CACHE_KEY,
  THEME_STYLE_ID,
} from '../../../src/renderer/utils/applyTheme';
import { resolveThemeById } from '../../../src/shared/theme/builtins';
```

Replace the test `it('caches css and appearance for first paint', …)` with:

```ts
  it('caches a versioned entry for first paint', () => {
    applyThemeCss('css-text', true);
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      v: 1,
      css: 'css-text',
      appearance: 'dark',
    });
    applyThemeCss('css-text', false, document, { bg: '#282a36', text: '#c9c9c9', logo: '#313442' });
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      v: 1,
      css: 'css-text',
      appearance: 'light',
      splash: { bg: '#282a36', text: '#c9c9c9', logo: '#313442' },
    });
  });
```

Append to the end of the file:

```ts
describe('splashColors', () => {
  it('keeps the built-in splash for Default Dark and Default Light', () => {
    expect(splashColors('default-dark', resolveThemeById('default-dark').vars)).toBeUndefined();
    expect(splashColors('default-light', resolveThemeById('default-light').vars)).toBeUndefined();
  });

  it('takes surface, secondary text and raised surface for other themes', () => {
    const vars = resolveThemeById('dracula-classic').vars;
    expect(splashColors('dracula-classic', vars)).toEqual({
      bg: vars['--color-surface'],
      text: vars['--color-text-secondary'],
      logo: vars['--color-surface-raised'],
    });
  });

  it('gives up when a value is not plain hex', () => {
    const vars = {
      '--color-surface': '#000000',
      '--color-text-secondary': 'rgba(1, 2, 3, 0.5)',
      '--color-surface-raised': '#111111',
    };
    expect(splashColors('mine', vars)).toBeUndefined();
  });
});

describe('index.html first-paint script (executed)', () => {
  const html = readFileSync(resolve(__dirname, '../../../src/renderer/index.html'), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
  const run = (): void => {
    new Function(script)();
  };

  beforeEach(() => {
    localStorage.clear();
    document.getElementById(THEME_STYLE_ID)?.remove();
    document.getElementById('theme-splash')?.remove();
    delete document.documentElement.dataset.appearance;
  });

  it('applies a version 1 entry, with splash colors', () => {
    localStorage.setItem(
      THEME_CSS_CACHE_KEY,
      JSON.stringify({
        v: 1,
        css: ':root:root { --a: 1; }',
        appearance: 'light',
        splash: { bg: '#282a36', text: '#c9c9c9', logo: '#313442' },
      })
    );
    run();
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(':root:root { --a: 1; }');
    expect(document.documentElement.dataset.appearance).toBe('light');
    expect(document.getElementById('theme-splash')?.textContent).toContain('background: #282a36;');
  });

  it('ignores entries without version 1', () => {
    localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify({ css: 'x', appearance: 'light' }));
    run();
    localStorage.setItem(
      THEME_CSS_CACHE_KEY,
      JSON.stringify({ v: 2, css: 'x', appearance: 'light' })
    );
    run();
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull();
    expect(document.documentElement.dataset.appearance).toBeUndefined();
  });

  it('skips splash values that are not plain hex', () => {
    localStorage.setItem(
      THEME_CSS_CACHE_KEY,
      JSON.stringify({
        v: 1,
        css: 'x',
        appearance: 'dark',
        splash: { bg: 'red; } body { display: none', text: '#ffffff', logo: '#000000' },
      })
    );
    run();
    expect(document.getElementById(THEME_STYLE_ID)).not.toBeNull();
    expect(document.getElementById('theme-splash')).toBeNull();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/renderer/utils/applyTheme.test.ts`
Expected: FAIL. The cache has no `v`; `splashColors` is not exported; "ignores entries without version 1" finds a style element.

- [ ] **Step 3: Update `src/renderer/utils/applyTheme.ts`**

Replace the top of the file, from `export const THEME_CSS_CACHE_KEY` through the `applyThemeCss` signature, with:

```ts
export const THEME_CSS_CACHE_KEY = 'claude-devtools-theme-css';
export const THEME_STYLE_ID = 'theme-vars';
/** The index.html first-paint script ignores any other version */
export const THEME_CACHE_VERSION = 1;

/** Splash colors for first paint. Plain `#rrggbb` only; index.html checks again. */
export interface ThemeSplash {
  bg: string;
  text: string;
  logo: string;
}

export interface ThemeCacheEntry {
  v: typeof THEME_CACHE_VERSION;
  css: string;
  appearance: 'dark' | 'light';
  splash?: ThemeSplash;
}

const SPLASH_HEX_RE = /^#[0-9a-f]{6}$/;

/** index.html's own splash already matches these two */
const SPLASH_KEEPS_DEFAULT = new Set(['default-dark', 'default-light']);

/**
 * Splash colors from a resolved theme: background, secondary text and raised surface.
 * Undefined for Default Dark and Default Light, and when any value is not plain hex.
 */
export function splashColors(
  themeId: string,
  vars: Record<string, string>
): ThemeSplash | undefined {
  if (SPLASH_KEEPS_DEFAULT.has(themeId)) return undefined;
  const values = new Map(Object.entries(vars));
  const bg = values.get('--color-surface');
  const text = values.get('--color-text-secondary');
  const logo = values.get('--color-surface-raised');
  if (!bg || !text || !logo) return undefined;
  return [bg, text, logo].every((v) => SPLASH_HEX_RE.test(v)) ? { bg, text, logo } : undefined;
}

let revision = 0;

export function applyThemeCss(
  css: string,
  isDarkBackground: boolean,
  doc: Document = document,
  splash?: ThemeSplash
): void {
```

and replace the line `localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify({ css, appearance }));` with:

```ts
    const entry: ThemeCacheEntry = {
      v: THEME_CACHE_VERSION,
      css,
      appearance,
      ...(splash ? { splash } : {}),
    };
    localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify(entry));
```

- [ ] **Step 4: Pass splash colors from `syncTheme`**

In `src/renderer/hooks/useTheme.ts`, change the import to `import { applyThemeCss, splashColors, THEME_STYLE_ID } from '../utils/applyTheme';` and the apply line to:

```ts
  applyThemeCss(css, resolved.isDarkBackground, doc, splashColors(theme.id, resolved.vars));
```

- [ ] **Step 5: Update the inline script in `src/renderer/index.html`**

Replace the whole `<script>` element in `<head>` (the one that reads `claude-devtools-theme-css`) with:

```html
  <script>
    // Flash prevention: apply the cached theme CSS before React loads.
    // Only cache version 1 is read; anything else falls back to index.css defaults.
    (function() {
      try {
        var cached = JSON.parse(localStorage.getItem('claude-devtools-theme-css') || 'null');
        if (!cached || cached.v !== 1 || typeof cached.css !== 'string') return;
        var style = document.createElement('style');
        style.id = 'theme-vars';
        style.textContent = cached.css;
        document.head.appendChild(style);
        document.documentElement.setAttribute('data-appearance', cached.appearance === 'light' ? 'light' : 'dark');
        // Splash colors for themes other than Default Dark and Default Light. Plain hex only.
        var s = cached.splash;
        var hex = /^#[0-9a-f]{6}$/;
        if (s && hex.test(s.bg) && hex.test(s.text) && hex.test(s.logo)) {
          var splash = document.createElement('style');
          splash.id = 'theme-splash';
          splash.textContent =
            ':root:root #splash { background: ' + s.bg + '; }' +
            ':root:root #splash-text { color: ' + s.text + '; }' +
            ':root:root .splash-logo-bg { fill: ' + s.logo + '; }' +
            ':root:root .splash-logo-shape { fill: ' + s.text + '; }';
          document.head.appendChild(splash);
        }
      } catch (e) {}
    })();
  </script>
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer`
Expected: PASS, 0 failed, including the existing "uses the same style id and cache key" and "reads the key that applyThemeCss writes" tests.

- [ ] **Step 7: Lint, format, typecheck, commit**

Run: `pnpm exec prettier --write src/renderer/utils/applyTheme.ts src/renderer/hooks/useTheme.ts test/renderer/utils/applyTheme.test.ts && pnpm exec eslint src/renderer/utils/applyTheme.ts src/renderer/hooks/useTheme.ts && pnpm typecheck`
Expected: clean. (Do not run prettier on `index.html`; it is not in the format glob and keeps its hand layout.)

```bash
git add src/renderer/utils/applyTheme.ts src/renderer/hooks/useTheme.ts src/renderer/index.html test/renderer/utils/applyTheme.test.ts
git commit -m "feat(theme): version the first-paint cache and color the splash per theme

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: General tab: every theme, file errors and "Import theme…"

Integration: needs judgment.

**Files:**
- Create: `src/renderer/utils/themeOptions.ts`
- Modify: `src/renderer/components/settings/sections/GeneralSection.tsx`
- Test: `test/renderer/utils/themeOptions.test.ts`

**Interfaces:**
- Consumes: `themeList`, `importThemeFromFile` (Task 9); `ThemeImportResult` (Task 5); `onThemeChange` (unchanged, writes `appearance.themeId`).
- Produces: `buildThemeOptions(list: readonly ThemeListEntry[]): { value: string; label: string }[]`, `themeFileProblems(list): { id: string; name: string; errors: string[] }[]`, `describeImportResult(result: ThemeImportResult): { kind: 'success' | 'error'; title: string; details: string[] }`, and the `ImportMessage` type.

The select lists every usable theme, built-ins first (the order `list()` returns). `SettingsSelect` can't disable single options, so files that failed to load are left out of it and listed under the row with their errors, next to files that loaded with warnings. The Import button shows only in Electron mode and shows the import's title plus stats, warnings or errors under the row. A successful import does not switch themes; the folder watcher refreshes the list and the user picks it. The full Appearance tab is Plan 3.

Judgment points: keep the new hooks above any early return in `GeneralSection` (there is none today); reuse the existing `isElectron` constant; match the button styling of the Claude root buttons in the same file. Check the result by eye in Task 13.

- [ ] **Step 1: Write the failing test**

Create `test/renderer/utils/themeOptions.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import {
  buildThemeOptions,
  describeImportResult,
  themeFileProblems,
} from '../../../src/renderer/utils/themeOptions';

import type { ThemeListEntry } from '../../../src/shared/theme/types';

const LIST: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416'] },
  {
    id: 'mine',
    name: 'Mine',
    builtIn: false,
    swatches: ['#101010'],
    errors: ['roles.x: unknown role ignored'],
  },
  {
    id: 'broken',
    name: 'broken.json',
    builtIn: false,
    swatches: [],
    errors: ['Could not read file: not valid JSON'],
  },
];

describe('buildThemeOptions', () => {
  it('lists usable themes in order and leaves out files that failed to load', () => {
    expect(buildThemeOptions(LIST)).toEqual([
      { value: 'default-dark', label: 'Default Dark' },
      { value: 'mine', label: 'Mine' },
    ]);
  });
});

describe('themeFileProblems', () => {
  it('collects every entry with errors', () => {
    expect(themeFileProblems(LIST)).toEqual([
      { id: 'mine', name: 'Mine', errors: ['roles.x: unknown role ignored'] },
      { id: 'broken', name: 'broken.json', errors: ['Could not read file: not valid JSON'] },
    ]);
  });
});

describe('describeImportResult', () => {
  const theme = {
    version: 1 as const,
    id: 'x',
    name: 'X',
    palette: { background: '#000', foreground: '#fff' },
  };

  it('describes a VS Code import with stats and warnings', () => {
    expect(
      describeImportResult({
        ok: true,
        theme,
        format: 'vscode',
        warnings: ['include "a" is not followed, so colors it would add are missing'],
        stats: { usedKeys: 12, unmappedCount: 300 },
      })
    ).toEqual({
      kind: 'success',
      title: 'Imported "X"',
      details: [
        'Used 12 VS Code colors. 300 had no match.',
        'include "a" is not followed, so colors it would add are missing',
      ],
    });
  });

  it('describes a failure with errors first', () => {
    expect(
      describeImportResult({ ok: false, errors: ['Not a theme file.'], warnings: ['w'] })
    ).toEqual({ kind: 'error', title: 'Import failed', details: ['Not a theme file.', 'w'] });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/renderer/utils/themeOptions.test.ts`
Expected: FAIL, `src/renderer/utils/themeOptions` cannot be resolved.

- [ ] **Step 3: Create `src/renderer/utils/themeOptions.ts`**

```ts
/**
 * Helpers for the theme select and the import result shown under it.
 */

import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeListEntry } from '@shared/theme/types';

export interface ThemeOption {
  value: string;
  label: string;
}

export interface ThemeFileProblem {
  id: string;
  name: string;
  errors: string[];
}

export interface ImportMessage {
  kind: 'success' | 'error';
  title: string;
  details: string[];
}

/** Every usable theme, in list order (built-ins first). Files that failed to load are left out. */
export function buildThemeOptions(list: readonly ThemeListEntry[]): ThemeOption[] {
  return list.filter((e) => e.swatches.length > 0).map((e) => ({ value: e.id, label: e.name }));
}

/** Theme files with errors or warnings, to list under the select */
export function themeFileProblems(list: readonly ThemeListEntry[]): ThemeFileProblem[] {
  return list.flatMap((e) =>
    e.errors && e.errors.length > 0 ? [{ id: e.id, name: e.name, errors: e.errors }] : []
  );
}

export function describeImportResult(result: ThemeImportResult): ImportMessage {
  if (!result.ok) {
    return {
      kind: 'error',
      title: 'Import failed',
      details: [...result.errors, ...result.warnings],
    };
  }
  const stats = result.stats
    ? [`Used ${result.stats.usedKeys} VS Code colors. ${result.stats.unmappedCount} had no match.`]
    : [];
  return {
    kind: 'success',
    title: `Imported "${result.theme.name}"`,
    details: [...stats, ...result.warnings],
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run test/renderer/utils/themeOptions.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Update `src/renderer/components/settings/sections/GeneralSection.tsx`**

Replace `import { BUILTIN_THEMES } from '@shared/theme/builtins';` with:

```ts
import {
  buildThemeOptions,
  describeImportResult,
  type ImportMessage,
  themeFileProblems,
} from '@renderer/utils/themeOptions';
```

Delete the module-level `// Theme options` comment and the `THEME_OPTIONS` constant. Insert directly before `// Claude Root state`:

```ts
  // Themes: built-ins plus files in ~/.claude/claude-devtools-themes/
  const themeList = useStore((s) => s.themeList);
  const importThemeFromFile = useStore((s) => s.importThemeFromFile);
  const themeOptions = useMemo(() => buildThemeOptions(themeList), [themeList]);
  const themeProblems = useMemo(() => themeFileProblems(themeList), [themeList]);
  const [importMessage, setImportMessage] = useState<ImportMessage | null>(null);
  const [importingTheme, setImportingTheme] = useState(false);

  const handleImportTheme = useCallback(async () => {
    setImportingTheme(true);
    try {
      const result = await importThemeFromFile();
      setImportMessage(result ? describeImportResult(result) : null);
    } finally {
      setImportingTheme(false);
    }
  }, [importThemeFromFile]);

```

Replace the Theme row:

```tsx
      <SettingRow label="Theme" description="Choose your preferred color theme">
        <SettingsSelect
          value={safeConfig.appearance.themeId}
          options={THEME_OPTIONS}
          onChange={onThemeChange}
          disabled={saving}
        />
      </SettingRow>
```

with:

```tsx
      <SettingRow label="Theme" description="Choose your preferred color theme">
        <div className="flex items-center gap-2">
          <SettingsSelect
            value={safeConfig.appearance.themeId}
            options={themeOptions}
            onChange={onThemeChange}
            disabled={saving}
          />
          {isElectron && (
            <button
              onClick={() => void handleImportTheme()}
              disabled={importingTheme}
              className="rounded-md px-3 py-1.5 text-sm transition-colors disabled:opacity-50"
              style={{
                backgroundColor: 'var(--color-surface-raised)',
                color: 'var(--color-text)',
              }}
            >
              {importingTheme ? 'Importing…' : 'Import theme…'}
            </button>
          )}
        </div>
      </SettingRow>
      {importMessage && (
        <div className="py-2 text-xs" role="status">
          <div
            className="font-medium"
            style={{
              color:
                importMessage.kind === 'error'
                  ? 'var(--tool-result-error-text)'
                  : 'var(--color-text)',
            }}
          >
            {importMessage.title}
          </div>
          {importMessage.details.map((line) => (
            <div key={line} style={{ color: 'var(--color-text-muted)' }}>
              {line}
            </div>
          ))}
        </div>
      )}
      {themeProblems.length > 0 && (
        <div className="py-2 text-xs">
          {themeProblems.map((problem) => (
            <div key={problem.id} className="py-0.5">
              <span style={{ color: 'var(--warning-text)' }}>{problem.name}: </span>
              <span style={{ color: 'var(--color-text-muted)' }}>{problem.errors.join(' · ')}</span>
            </div>
          ))}
        </div>
      )}
```

- [ ] **Step 6: Lint, format, typecheck, run the renderer tests**

Run: `pnpm exec prettier --write src/renderer/utils/themeOptions.ts src/renderer/components/settings/sections/GeneralSection.tsx test/renderer/utils/themeOptions.test.ts && pnpm exec eslint src/renderer/utils/themeOptions.ts src/renderer/components/settings/sections/GeneralSection.tsx && pnpm typecheck && pnpm vitest run test/renderer`
Expected: clean and passing.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/utils/themeOptions.ts src/renderer/components/settings/sections/GeneralSection.tsx test/renderer/utils/themeOptions.test.ts
git commit -m "feat(theme): list every theme in Settings and import theme files

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Verify in the running app

Integration: needs judgment.

**Files:** none changed unless a check fails.

- [ ] **Step 1: Full checks**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: typecheck clean, lint 0 errors (the existing warnings stay), every test file passes.

- [ ] **Step 2: Run the app**

Run: `pnpm dev`. Then check each of these:

1. **Import a VS Code theme.** Settings > General > "Import theme…", pick a VS Code theme file (for example `src/shared/theme/builtins/sources/dark-2026.vscode.jsonc`, or any marketplace theme's `themes/*.json`). The status under the row reads `Imported "…"` with a "Used N VS Code colors. M had no match." line. Within a second the select lists the new theme, and `~/.claude/claude-devtools-themes/<id>.json` exists. Select it: the app recolors.
2. **Built-ins.** Select Dark 2026, Light 2026 and Dracula Classic in turn. Each recolors the tab bar, sidebar, chat, a code block, a tool card and the composer. Light 2026 renders Mermaid diagrams in light style and the other two in dark style. Open the right-pane terminal and run `printf '\e[31mred \e[32mgreen \e[34mblue\e[0m\n'`: Dracula shows its Terminal.app colors (blue is `#BD93F9`).
3. **Live edit.** With the imported theme active, edit its file on disk (change `palette.background` to `#330000` and save). The app updates within about a second without touching Settings.
4. **Invalid file.** Write `{ nope` to `~/.claude/claude-devtools-themes/broken.json`. The app keeps running; Settings shows `broken.json: Could not read file: not valid JSON` under the Theme row, and `broken` is not in the select. Delete the file; the message goes away.
5. **Duplicate, both modes (no UI until Plan 3).** In DevTools on the main window run:
   - `await window.electronAPI.themes.duplicate('default-dark', 'Follow Copy', 'follow-palette')`, then check `Object.keys((await window.electronAPI.themes.get('follow-copy')).roles).some(k => k.startsWith('--'))` is `false`.
   - `await window.electronAPI.themes.duplicate('default-dark', 'Exact Copy', 'exact')`, then the same check on `'exact-copy'` is `true`.
   - Both appear in the select. Select "Exact Copy": it looks identical to Default Dark.
   - `await window.electronAPI.themes.save({ ...(await window.electronAPI.themes.get('default-dark')), name: 'x' })` rejects with `"default-dark" is a built-in theme and can't be overwritten`.
6. **Export.** `await window.electronAPI.themes.exportToFile('dracula-classic')` opens a save dialog defaulting to `dracula-classic.json`; importing the written file through "Import theme…" succeeds with no warnings and creates id `dracula-classic-2` (the name stays "Dracula Classic").
7. **First paint.** With Dracula Classic active, quit and relaunch: the splash is flat `#282a36` and the first frame is Dracula with no Default Dark flash. Switch to Default Dark, relaunch: the splash is today's dark gradient. In DevTools, `JSON.parse(localStorage.getItem('claude-devtools-theme-css')).v` is `1`.
8. **Custom active theme at launch.** With the imported custom theme active, relaunch: no Default Dark flash before it applies.

- [ ] **Step 3: Clean up and report**

Delete the test files you created in `~/.claude/claude-devtools-themes/`. Commit any fixes with the trailer above. Report which of the eight checks passed, with a screenshot of Dark 2026, Light 2026 and Dracula Classic if possible.

---
## Self-review

**Spec and brief coverage**

| Item | Task |
|---|---|
| A. Roles `surface.hover`, `selection`, `diff.addedBg`, `diff.removedBg`, `search.highlight`, `search.highlightActive`; wired where a variable exists; pins regenerated; snapshots exact; `link` stays blue | 2 |
| B. `parseThemeFile` (tolerant, field-level messages, unknown keys and roles warn, missing background/foreground is an error) | 3 |
| B. `parseColor` arity, balanced `isSafePin`, exported `THEME_ID_RE` reused in `configValidation.ts`, `slugifyThemeId`, four palette fallback tests | 1 |
| C. `regions` type and validation; `resolveTheme` ignores them until Plan 4 (stated and tested) | 3 |
| D. VS Code importer with `jsonc-parser`, mapping tables, token specificity, `include` warning, `{ theme, warnings, usedKeys, unmappedCount }` | 4 |
| D. Format detection: native, VS Code, "Not a theme file." | 5 |
| E. Dark 2026 and Light 2026 generated by an ESM `pnpm tsx` script; fresh-import equality test; Dracula Classic from the appendix; picker order; all pass `parseThemeFile` (zero errors, zero warnings) and `isSafePin` | 6 |
| F. `ThemeStore`: list with swatches and errors, get, save (rejects built-in ids, `THEME_ID_RE`), delete, rename, duplicate in both modes, atomic writes, debounced watcher, invalid files listed not thrown | 7 |
| G. `themes` IPC domain, validation, preload bridge, optional `ElectronAPI.themes`, browser mode decision, `importFromText`/`importFromFile`, `exportToFile` with `showSaveDialog`, `onChange` | 8 |
| H. Themes slice (list, custom files, loading, error, refresh on `onChange`) | 9 |
| H. `useTheme`/`useApplyTheme` resolve custom, then built-in, then Default Dark; keep "wait for config"; Mermaid reads the store | 10 |
| H. General tab select lists every theme, shows file errors, "Import theme…" with warnings and errors | 12 |
| I. Cache `{ v: 1, css, appearance }`, `index.html` ignores other versions, splash colors added | 11 |
| J. Verify in the running app: VS Code import, three built-ins, live edit, invalid file, duplicate both modes via DevTools | 13 |
| Spec testing list: schema, importer (JSONC, fallbacks, specificity, descendant selectors, colors-only, tokenColors-only, built-in match), built-ins zero errors and warnings, theme store incl. watcher events | 3, 4, 5, 6, 7, 8 |

**Plan 1 carry-over, "Plan 2" items**
- `schema.ts` hardens `parseColor` arity (Task 1), rejects unbalanced pins (Task 1), warns on unknown role keys (Task 3). `ResolvedTheme.warnings` is surfaced indirectly: the same pin checks now run in `parseThemeFile`, so a file with a bad pin shows the error in the picker (Tasks 3, 7, 12) instead of only in `resolveTheme`.
- Theme id regex exported from `src/shared/theme/ids.ts` and used by `configValidation`, `schema`, `ThemeStore` and the IPC guards (Tasks 1, 3, 7, 8).
- Palette fallback tests added (Task 1).
- Splash colors come from the cache, and Mermaid reads the store (Tasks 10, 11).
- First-paint cache versioned (Task 11).
- "Decided 12-11-2026": frozen role names plus the six additions (Task 2); duplicate defaults to Follow palette with Exact copy (Task 7; the "Unpin all" banner is editor UI, Plan 3); Light 2026 replaces Bearded (Task 6).

**Placeholder scan:** no TBD or "similar to" steps; every code step has the full code; Tasks 8, 10, 12 and 13 name their judgment points explicitly.

**Type consistency:** `ThemeListEntry`, `ThemeDuplicateMode`, `ThemeImportResult`, `ThemeOpResult<T>`, `ThemesAPI`, `findTheme(id, custom)`, `syncTheme(theme, ready, hasApplied, doc)` and `applyThemeCss(css, isDark, doc, splash)` are spelled the same in every task that uses them.

**Verified before writing:** every task's code was applied to a scratch copy of this branch. With all 12 code tasks applied: `pnpm typecheck` clean, `pnpm lint` 0 errors, `pnpm test` 108 files and 1228 tests passing; the ThemeStore and IPC watcher tests passed three runs in a row; `generate-default-pins.ts` printed 126 and 121 pins and left both default JSON files byte-identical; `generate-vscode-builtins.ts` printed the counts in Task 6.

**Out of scope here (later plans):** the Appearance tab, palette editor, "Unpin all" banner and pinned-variable list (Plan 3); region rendering, `data-region` roots and a CSS variable for text selection (Plan 4); a renderer UI for duplicate, rename, delete and export (Plan 3; the IPC exists now).

---
## Carry-over (written after execution, 12-11-2026)

**Decided during execution**
- Dracula Classic `currentLine` is `#44475A` (Mike). `#6272A4` matched the comment color and hid muted text on hovered rows.
- Pins reject `url()`, `image()`, `image-set()`, `cross-fade()`, `element()`, `src()` and control characters (Mike). The app has no CSP.
- Import errors read as `Invalid JSON at line L, column C: …`, `File is empty.`, and `No usable editor.background or editor.foreground color found.` for VS Code files.
- `useSettingsConfig` keeps any valid theme id (`normalizeThemeId`); Settings shows a note when the active theme file is gone.
- User-file messages in Settings are capped: 5 per file, 200 characters each, then `+N more`. Duplicate theme names show as `name (id)`.
- `takenIds` includes lowercased file stems, so a new slug never collides with a file on case-insensitive APFS.

**Plan 3 must handle**
- Refetch ordering: add a sequence counter to `fetchThemes` before the editor saves often.
- ThemeStore temp names can collide within one millisecond, and slug picking is not atomic. Fix before frequent saves.
- Files with a bad name or a built-in name cannot be deleted through the store. The UI must explain this or offer a fix.
- `rename` rewrites a tolerant-loaded file and drops ignored keys. Warn or keep the raw file.
- Deleting a missing theme returns raw ENOENT text. Export opens the save dialog before checking the id.
- `save()` without an id can overwrite another theme. Guard it in the editor flow.
- `themeSwatches` can emit `rgba()` for translucent palette colors. Use hex before the picker renders swatches.
- The folder watcher does not re-arm if the folder is deleted while the app runs.
- Test gaps: `surface.hover` via the `currentLine` → `selection` fallback; schema hostile keys, long names, non-object roles; `useApplyTheme` wiring (no `renderHook` in the repo).

**Plan 4**
- An invalid region key falls through silently in the VS Code importer.

**Known, not planned**
- Editing `appearance.themeId` in the config file directly is not applied until a theme is picked in Settings. This predates Plan 2: there is no config push channel.
- `importText` caps characters, not bytes (the file path checks bytes).
- Windows reserved names (`con`, `nul`) are valid ids and fail cleanly on save.
- `scripts/theme/*.ts` are outside the eslint project service.
