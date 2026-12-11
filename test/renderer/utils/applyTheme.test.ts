import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

  it('removes a stale cache entry when the write fails', () => {
    applyThemeCss('old', true);
    expect(localStorage.getItem(THEME_CSS_CACHE_KEY)).not.toBeNull();
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      applyThemeCss('new', true);
    } finally {
      spy.mockRestore();
    }
    expect(localStorage.getItem(THEME_CSS_CACHE_KEY)).toBeNull();
  });
});

describe('index.html first-paint script', () => {
  afterEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
  });

  const html = readFileSync(resolve(__dirname, '../../../src/renderer/index.html'), 'utf8');

  it('uses the same style id and cache key as applyThemeCss', () => {
    expect(html).toContain(`'${THEME_CSS_CACHE_KEY}'`);
    expect(html).toContain(`'${THEME_STYLE_ID}'`);
  });

  it('reads the key that applyThemeCss writes', () => {
    const setItem = vi.spyOn(localStorage, 'setItem');
    applyThemeCss('css-text', true);
    const writtenKey = setItem.mock.calls[0][0];
    setItem.mockRestore();
    expect(html).toContain(`localStorage.getItem('${writtenKey}')`);
  });
});
