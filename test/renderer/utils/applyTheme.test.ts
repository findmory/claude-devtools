import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyThemeCss,
  splashColors,
  THEME_CSS_CACHE_KEY,
  THEME_STYLE_ID,
} from '../../../src/renderer/utils/applyTheme';
import { resolveThemeById } from '../../../src/shared/theme/builtins';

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

  it('caches a versioned entry for first paint', () => {
    applyThemeCss('css-text', true);
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      v: 1,
      css: 'css-text',
      appearance: 'dark',
    });
    applyThemeCss('css-text', false, document, { bg: '#282a36', text: '#c9c9c9', logo: '#313442' });
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      v: 1,
      css: 'css-text',
      appearance: 'light',
      splash: { bg: '#282a36', text: '#c9c9c9', logo: '#313442' },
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

describe('splashColors', () => {
  it('keeps the built-in splash for Default Dark and Default Light', () => {
    expect(splashColors('default-dark', resolveThemeById('default-dark').vars)).toBeUndefined();
    expect(splashColors('default-light', resolveThemeById('default-light').vars)).toBeUndefined();
  });

  it('takes surface, secondary text and raised surface for other themes', () => {
    const vars = resolveThemeById('dracula-classic').vars;
    expect(splashColors('dracula-classic', vars)).toEqual({
      bg: vars['--color-surface'],
      text: vars['--color-text-secondary'],
      logo: vars['--color-surface-raised'],
    });
  });

  it('gives up when a value is not plain hex', () => {
    const vars = {
      '--color-surface': '#000000',
      '--color-text-secondary': 'rgba(1, 2, 3, 0.5)',
      '--color-surface-raised': '#111111',
    };
    expect(splashColors('mine', vars)).toBeUndefined();
  });
});

describe('index.html first-paint script (executed)', () => {
  const html = readFileSync(resolve(__dirname, '../../../src/renderer/index.html'), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

  /** Run the real inline script in a fresh happy-dom window whose cache holds `cached` */
  const run = (cached: unknown): Document => {
    const win = new Window({ settings: { disableJavaScriptEvaluation: false } });
    win.localStorage.setItem(THEME_CSS_CACHE_KEY, JSON.stringify(cached));
    win.eval(script);
    return win.document as unknown as Document;
  };

  it('applies a version 1 entry, with splash colors', () => {
    const doc = run({
      v: 1,
      css: ':root:root { --a: 1; }',
      appearance: 'light',
      splash: { bg: '#282a36', text: '#c9c9c9', logo: '#313442' },
    });
    expect(doc.getElementById(THEME_STYLE_ID)?.textContent).toBe(':root:root { --a: 1; }');
    expect(doc.documentElement.dataset.appearance).toBe('light');
    expect(doc.getElementById('theme-splash')?.textContent).toContain('background: #282a36;');
  });

  it('ignores entries without version 1', () => {
    for (const cached of [
      { css: 'x', appearance: 'light' },
      { v: 2, css: 'x', appearance: 'light' },
    ]) {
      const doc = run(cached);
      expect(doc.getElementById(THEME_STYLE_ID)).toBeNull();
      expect(doc.documentElement.dataset.appearance).toBeUndefined();
    }
  });

  it('skips splash values that are not plain hex', () => {
    const doc = run({
      v: 1,
      css: 'x',
      appearance: 'dark',
      splash: { bg: 'red; } body { display: none', text: '#ffffff', logo: '#000000' },
    });
    expect(doc.getElementById(THEME_STYLE_ID)).not.toBeNull();
    expect(doc.getElementById('theme-splash')).toBeNull();
  });
});
