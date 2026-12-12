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

const pick = (vars: Record<string, string>, keys: string[]): Record<string, string> => {
  const wanted = new Set(keys);
  return Object.fromEntries(Object.entries(vars).filter(([k]) => wanted.has(k)));
};

describe('built-in themes', () => {
  it('lists the built-ins in picker order', () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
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

  it("Default Dark and Default Light keep xterm's ANSI palette", () => {
    const xtermAnsi = {
      '--ansi-black': '#2e3436',
      '--ansi-red': '#cc0000',
      '--ansi-green': '#4e9a06',
      '--ansi-yellow': '#c4a000',
      '--ansi-blue': '#3465a4',
      '--ansi-magenta': '#75507b',
      '--ansi-cyan': '#06989a',
      '--ansi-white': '#d3d7cf',
      '--ansi-bright-black': '#555753',
      '--ansi-bright-red': '#ef2929',
      '--ansi-bright-green': '#8ae234',
      '--ansi-bright-yellow': '#fce94f',
      '--ansi-bright-blue': '#729fcf',
      '--ansi-bright-magenta': '#ad7fa8',
      '--ansi-bright-cyan': '#34e2e2',
      '--ansi-bright-white': '#eeeeec',
    };
    expect(pick(resolveThemeById('default-dark').vars, Object.keys(xtermAnsi))).toEqual(xtermAnsi);
    expect(pick(resolveThemeById('default-light').vars, Object.keys(xtermAnsi))).toEqual(xtermAnsi);
  });

  it('index.css :root still equals the Default Dark snapshot', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../../src/renderer/index.css'), 'utf8');
    expect(parseCssVarBlocks(css)[':root']).toEqual(darkSnapshot);
  });

  it('falls back to Default Dark for unknown ids', () => {
    expect(resolveThemeById('nope').id).toBe('default-dark');
  });
});
