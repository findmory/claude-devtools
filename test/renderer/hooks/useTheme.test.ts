import { beforeEach, describe, expect, it } from 'vitest';

import { syncTheme } from '../../../src/renderer/hooks/useTheme';
import { THEME_CSS_CACHE_KEY, THEME_STYLE_ID } from '../../../src/renderer/utils/applyTheme';
import { buildThemeCss } from '../../../src/shared/theme/resolve';
import { resolveThemeById } from '../../../src/shared/theme/builtins';

const css = (id: string): string => buildThemeCss(resolveThemeById(id));

describe('syncTheme', () => {
  beforeEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
    document.body.classList.remove('theme-transitioning');
    localStorage.clear();
  });

  it('writes nothing while config is not loaded', () => {
    const r = syncTheme('default-dark', false, false);
    expect(r).toEqual({ applied: false, transitioning: false });
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull();
    expect(localStorage.getItem(THEME_CSS_CACHE_KEY)).toBeNull();
  });

  it('applies and caches default-light once config is loaded', () => {
    syncTheme('default-light', true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-light'));
    expect(JSON.parse(localStorage.getItem(THEME_CSS_CACHE_KEY)!)).toEqual({
      css: css('default-light'),
      appearance: 'light',
    });
  });

  it('applies Default Dark for unknown or non-string ids', () => {
    // The hook maps non-string ids to the default before calling syncTheme
    syncTheme('no-such-theme', true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-dark'));
    expect(document.documentElement.dataset.appearance).toBe('dark');
  });

  it('adds theme-transitioning only after the first apply', () => {
    const first = syncTheme('default-light', true, false);
    expect(first.transitioning).toBe(false);
    expect(document.body.classList.contains('theme-transitioning')).toBe(false);
    const next = syncTheme('default-dark', true, true);
    expect(next.transitioning).toBe(true);
    expect(document.body.classList.contains('theme-transitioning')).toBe(true);
  });
});
