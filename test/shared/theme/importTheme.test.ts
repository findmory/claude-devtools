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
