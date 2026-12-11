import { beforeEach, describe, expect, it } from 'vitest';

import {
  applyThemeCss,
  THEME_CSS_CACHE_KEY,
  THEME_STYLE_ID,
} from '../../../src/renderer/utils/applyTheme';

describe('applyThemeCss', () => {
  beforeEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
    localStorage.clear();
  });

  it('creates one style element and reuses it', () => {
    applyThemeCss(':root:root { --a: 1; }', true);
    applyThemeCss(':root:root { --a: 2; }', true);
    const els = document.querySelectorAll(`#${THEME_STYLE_ID}`);
    expect(els).toHaveLength(1);
    expect(els[0].textContent).toBe(':root:root { --a: 2; }');
  });

  it('sets appearance and bumps the revision', () => {
    applyThemeCss('x', false);
    const rev1 = Number(document.documentElement.dataset.themeRev);
    expect(document.documentElement.dataset.appearance).toBe('light');
    applyThemeCss('x', true);
    expect(document.documentElement.dataset.appearance).toBe('dark');
    expect(Number(document.documentElement.dataset.themeRev)).toBe(rev1 + 1);
  });

  it('caches css and appearance for first paint', () => {
    applyThemeCss('css-text', true);
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      css: 'css-text',
      appearance: 'dark',
    });
  });
});
