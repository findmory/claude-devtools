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
