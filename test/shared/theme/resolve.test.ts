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

const compareCodeUnits = (x: string, y: string): number => {
  if (x < y) return -1;
  return x > y ? 1 : 0;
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
    expect(Object.keys(resolved.vars).sort(compareCodeUnits)).toEqual(
      Object.keys(CSS_VARS).sort(compareCodeUnits)
    );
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

  it('lets a pin beat a role override that feeds the same variable', () => {
    const resolved = resolveTheme({
      ...dracula,
      roles: { 'surface.base': '#000000', '--color-surface': '#abcdef' },
    });
    expect(resolved.vars['--color-surface']).toBe('#abcdef');
  });

  it('detects light backgrounds', () => {
    expect(
      resolveTheme({ ...dracula, palette: { background: '#f9f9f7', foreground: '#1c1b19' } })
        .isDarkBackground
    ).toBe(false);
  });
});

describe('buildThemeCss', () => {
  it('emits one :root:root block with sorted variables', () => {
    const css = buildThemeCss({
      id: 'x',
      name: 'x',
      isDarkBackground: true,
      vars: { '--b': '2', '--a': '1' },
    });
    expect(css).toBe(':root:root {\n  --a: 1;\n  --b: 2;\n}\n');
  });

  it('orders names by code unit, like a plain sort', () => {
    const css = buildThemeCss({
      id: 'x',
      name: 'x',
      isDarkBackground: true,
      vars: { '--ab': '1', '--a-b': '2' },
    });
    expect(css).toBe(':root:root {\n  --a-b: 2;\n  --ab: 1;\n}\n');
    expect(['--ab', '--a-b'].sort(compareCodeUnits)).toEqual(['--a-b', '--ab']);
  });
});
