// test/shared/theme/resolve.test.ts
import { describe, expect, it } from 'vitest';

import darkSnapshot from '../../fixtures/theme/default-dark.vars.json';
import defaultDark from '../../../src/shared/theme/builtins/default-dark.json';
import defaultLight from '../../../src/shared/theme/builtins/default-light.json';
import { CSS_VARS } from '../../../src/shared/theme/cssVarMap';
import { buildThemeCss, isSafePin, resolveTheme } from '../../../src/shared/theme/resolve';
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

describe('pinned variable guard', () => {
  const withPins = (roles: Record<string, string>): ThemeFile => ({ ...dracula, roles });

  it('drops hostile values and keys with a warning', () => {
    const resolved = resolveTheme(
      withPins({
        '--evil': 'red; } body { display:none } :root:root { --z: 1',
        '--bad{}': '1px',
        '--ok-shadow': '0 1px 2px 0 rgba(0, 0, 0, 0.05), 0 0 0 1px #fff',
      })
    );
    expect(resolved.vars['--evil']).toBeUndefined();
    expect(resolved.vars['--bad{}']).toBeUndefined();
    expect(resolved.vars['--ok-shadow']).toBe('0 1px 2px 0 rgba(0, 0, 0, 0.05), 0 0 0 1px #fff');
    expect(resolved.warnings).toHaveLength(2);
    expect(resolved.warnings?.[0]).toContain('--evil');
    const css = buildThemeCss(resolved);
    expect(css.match(/[{}]/g)).toEqual(['{', '}']);
  });

  it('omits warnings when every pin is valid', () => {
    expect(resolveTheme(withPins({ '--not-mapped': '1px' })).warnings).toBeUndefined();
  });

  it('rejects comments, at-rules, angle brackets, backslashes, empty and long values', () => {
    for (const v of ['a/*b', '@import x', '<b>', 'a\\b', '   ', 'x'.repeat(201)]) {
      expect(isSafePin('--x', v)).toBe(false);
    }
    expect(isSafePin('--' + 'a'.repeat(65), '1')).toBe(false);
    expect(isSafePin('color', '1')).toBe(false);
  });

  it('accepts every pin in the built-in themes', () => {
    for (const theme of [defaultDark, defaultLight] as ThemeFile[]) {
      const pins = Object.entries(theme.roles ?? {}).filter(([k]) => k.startsWith('--'));
      expect(pins.length).toBeGreaterThan(0);
      for (const [k, v] of pins) expect(isSafePin(k, v), k).toBe(true);
    }
  });

  it('computes isDarkBackground from the final surface', () => {
    const resolved = resolveTheme(withPins({ '--color-surface': '#ffffff' }));
    expect(resolved.isDarkBackground).toBe(false);
  });
});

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

describe('isSafePin resource loading', () => {
  it('rejects resource-loading functions in any case, with or without a space', () => {
    for (const v of [
      'url(https://x.test/a.png)',
      'URL(x)',
      'url (x)',
      'image(x)',
      'image-set(x 1x)',
      '-webkit-image-set(x 1x)',
      'cross-fade(x, y)',
      'element(#a)',
      'src(x)',
      'rgba(0,0,0,.5), Url (x)',
    ]) {
      expect(isSafePin('--x', v), v).toBe(false);
    }
  });

  it('rejects control characters', () => {
    for (const code of [0x00, 0x0a, 0x1f, 0x7f]) {
      expect(isSafePin('--x', `red${String.fromCharCode(code)}`), String(code)).toBe(false);
    }
  });

  it('still accepts ordinary colors and var()', () => {
    for (const v of ['rgba(1, 2, 3, 0.5)', 'var(--x)', 'var(--x, #fff)']) {
      expect(isSafePin('--x', v), v).toBe(true);
    }
  });
});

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
