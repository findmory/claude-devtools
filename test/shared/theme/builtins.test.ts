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
