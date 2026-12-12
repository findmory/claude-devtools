import * as fs from 'fs';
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

// Literal repo-relative paths, as importTheme.test.ts does.
const FILES = new Map<string, { source: string; committed: string }>([
  [
    'dark-2026',
    {
      source: fs.readFileSync('src/shared/theme/builtins/sources/dark-2026.vscode.jsonc', 'utf8'),
      committed: fs.readFileSync('src/shared/theme/builtins/dark-2026.json', 'utf8'),
    },
  ],
  [
    'light-2026',
    {
      source: fs.readFileSync('src/shared/theme/builtins/sources/light-2026.vscode.jsonc', 'utf8'),
      committed: fs.readFileSync('src/shared/theme/builtins/light-2026.json', 'utf8'),
    },
  ],
]);

describe('VS Code-derived built-ins', () => {
  for (const { id, name, source } of VSCODE_BUILTINS) {
    it(`${id} matches a fresh import of ${source}`, () => {
      const files = FILES.get(id)!;
      const { value, errors } = parseJsonc(files.source);
      expect(errors).toEqual([]);
      const fresh = importVscodeTheme(value as Record<string, unknown>, { id, name });
      expect(fresh.warnings).toEqual([]);
      expect(JSON.parse(files.committed) as ThemeFile).toEqual(fresh.theme);
    });
  }

  it('ships the VS Code license next to the sources', () => {
    const license = fs.readFileSync('src/shared/theme/builtins/sources/LICENSE-vscode.txt', 'utf8');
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
