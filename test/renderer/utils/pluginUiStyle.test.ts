import { describe, expect, it } from 'vitest';

import {
  boxStyle,
  colorOf,
  isTruncating,
  safeHref,
  sizeOf,
  spaceOf,
  svgDataUrl,
  textStyle,
} from '../../../src/renderer/utils/pluginUiStyle';

describe('colorOf', () => {
  it('maps theme keys and passes safe CSS colors', () => {
    expect(colorOf('inactive')).toBe('var(--color-text-muted)');
    expect(colorOf('merged')).toBe('#a78bfa');
    expect(colorOf('#4f8ff7')).toBe('#4f8ff7');
    expect(colorOf('rgb(1, 2, 3)')).toBe('rgb(1, 2, 3)');
    expect(colorOf('redBright')).toBe('red');
    expect(colorOf('ansi:green')).toBe('green');
  });

  it('refuses anything that could inject CSS', () => {
    expect(colorOf('red; background: url(x)')).toBeUndefined();
    expect(colorOf('url(javascript:x)')).toBeUndefined();
    expect(colorOf(3)).toBeUndefined();
    expect(colorOf('')).toBeUndefined();
  });
});

describe('spaceOf and sizeOf', () => {
  it('turns cells and named steps into px', () => {
    expect(spaceOf(2)).toBe(12);
    expect(spaceOf('md')).toBe(8);
    expect(spaceOf('huge')).toBeUndefined();
  });

  it('turns cells into ch and keeps CSS sizes', () => {
    expect(sizeOf(10)).toBe('10ch');
    expect(sizeOf('100%')).toBe('100%');
    expect(sizeOf('calc(1px)')).toBeUndefined();
  });
});

describe('boxStyle', () => {
  it('defaults to a shrinking row like Ink', () => {
    expect(boxStyle({})).toMatchObject({ display: 'flex', flexDirection: 'row', flexShrink: 1 });
  });

  it('maps layout props and ignores unknown values', () => {
    const style = boxStyle({
      flexDirection: 'column',
      alignItems: 'center',
      paddingX: 1,
      marginTop: 1,
      flexGrow: 1,
      justifyContent: 'evil',
      display: 'none',
    });
    expect(style).toMatchObject({
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      paddingLeft: 6,
      paddingRight: 6,
      marginTop: 6,
      flexGrow: 1,
    });
    expect(style.justifyContent).toBeUndefined();
  });
});

describe('textStyle', () => {
  it('maps color, weight and decoration', () => {
    expect(
      textStyle({ color: 'suggestion', bold: true, underline: true, strikethrough: true })
    ).toEqual({
      color: '#60a5fa',
      fontWeight: 600,
      textDecoration: 'underline line-through',
    });
    expect(textStyle({ dimColor: true })).toEqual({ color: 'var(--color-text-muted)' });
    expect(textStyle({ weight: 'semibold', bold: true }).fontWeight).toBe(600);
  });

  it('detects truncating wrap modes', () => {
    expect(isTruncating({ wrap: 'truncate-end' })).toBe(true);
    expect(isTruncating({ wrap: 'wrap' })).toBe(false);
    expect(isTruncating({})).toBe(false);
  });
});

describe('svgDataUrl', () => {
  it('encodes SVG documents for <img>', () => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>');
    expect(url).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  });

  it('refuses non-SVG input', () => {
    expect(svgDataUrl('<script>alert(1)</script>')).toBeNull();
    expect(svgDataUrl(5)).toBeNull();
  });
});

describe('safeHref', () => {
  it('allows web and mail links only', () => {
    expect(safeHref('https://github.com/x')).toBe('https://github.com/x');
    expect(safeHref('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('file:///etc/passwd')).toBeNull();
  });
});
