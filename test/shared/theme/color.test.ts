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

describe('parseColor arity', () => {
  it('requires exactly 3 channels for rgb() and 4 for rgba()', () => {
    expect(parseColor('rgb(1, 2, 3, 0.5)')).toBeNull();
    expect(parseColor('rgba(1, 2, 3)')).toBeNull();
    expect(parseColor('rgba(1, 2, 3, 0.5, 9)')).toBeNull();
    expect(parseColor('RGBA(1, 2, 3, 0.5)')).toEqual({ r: 1, g: 2, b: 3, a: 0.5 });
    expect(parseColor('rgb((1, 2, 3)')).toBeNull();
  });
});
