import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isThemeReady, runThemeEffect, syncTheme } from '../../../src/renderer/hooks/useTheme';
import { THEME_CSS_CACHE_KEY, THEME_STYLE_ID } from '../../../src/renderer/utils/applyTheme';
import { findTheme, resolveThemeById } from '../../../src/shared/theme/builtins';
import { buildThemeCss } from '../../../src/shared/theme/resolve';

import type { ThemeFile } from '../../../src/shared/theme/types';

const css = (id: string): string => buildThemeCss(resolveThemeById(id));

const custom: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#fefefe', foreground: '#111111' },
};

describe('isThemeReady', () => {
  it('waits for config, and for the theme list when the id is not a built-in', () => {
    expect(isThemeReady('default-light', false, true)).toBe(false);
    expect(isThemeReady('default-light', true, false)).toBe(true);
    expect(isThemeReady('mine', true, false)).toBe(false);
    expect(isThemeReady('mine', true, true)).toBe(true);
  });
});

describe('syncTheme', () => {
  beforeEach(() => {
    document.getElementById(THEME_STYLE_ID)?.remove();
    document.body.classList.remove('theme-transitioning');
    localStorage.clear();
  });

  it('writes nothing until ready', () => {
    const r = syncTheme(findTheme('default-dark'), false, false);
    expect(r).toEqual({ applied: false, transitioning: false, isDark: true });
    expect(document.getElementById(THEME_STYLE_ID)).toBeNull();
    expect(localStorage.getItem(THEME_CSS_CACHE_KEY)).toBeNull();
  });

  it('applies default-light and reports a light background', () => {
    const r = syncTheme(findTheme('default-light'), true, false);
    expect(r).toEqual({ applied: true, transitioning: false, isDark: false });
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-light'));
  });

  it('applies a custom theme found in the custom list', () => {
    syncTheme(findTheme('mine', [custom]), true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toContain(
      '--color-surface: #fefefe;'
    );
    expect(document.documentElement.dataset.appearance).toBe('light');
  });

  it('falls back to Default Dark for unknown ids', () => {
    syncTheme(findTheme('no-such-theme', [custom]), true, false);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toBe(css('default-dark'));
  });

  it('transitions only on a real change after the first apply', () => {
    expect(syncTheme(findTheme('default-light'), true, false).transitioning).toBe(false);
    expect(syncTheme(findTheme('default-light'), true, true).transitioning).toBe(false);
    expect(document.body.classList.contains('theme-transitioning')).toBe(false);
    expect(syncTheme(findTheme('dracula-classic'), true, true).transitioning).toBe(true);
    expect(document.body.classList.contains('theme-transitioning')).toBe(true);
  });
});

describe('runThemeEffect', () => {
  const noop = (): void => undefined;
  const body = (): DOMTokenList => document.body.classList;

  beforeEach(() => {
    vi.useFakeTimers();
    document.getElementById(THEME_STYLE_ID)?.remove();
    body().remove('theme-transitioning');
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('removes the transition class after the window', () => {
    runThemeEffect(findTheme('default-light'), true, false, () => false, noop);
    const run = runThemeEffect(findTheme('dracula-classic'), true, true, () => false, noop);
    expect(body().contains('theme-transitioning')).toBe(true);
    vi.advanceTimersByTime(250);
    expect(body().contains('theme-transitioning')).toBe(false);
    run.cleanup();
  });

  it('does not leave the class on when a same-CSS refetch re-runs inside the window', () => {
    runThemeEffect(findTheme('default-light'), true, false, () => false, noop);
    const first = runThemeEffect(findTheme('dracula-classic'), true, true, () => false, noop);
    expect(body().contains('theme-transitioning')).toBe(true);
    first.cleanup();
    const refetched = { ...findTheme('dracula-classic') };
    const second = runThemeEffect(refetched, true, true, () => false, noop);
    expect(second.applied).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(body().contains('theme-transitioning')).toBe(false);
  });

  it('writes the store only when light/dark differs', () => {
    const calls: boolean[] = [];
    runThemeEffect(
      findTheme('default-light'),
      true,
      false,
      () => false,
      (v) => calls.push(v)
    );
    expect(calls).toEqual([]);
    runThemeEffect(
      findTheme('default-light'),
      true,
      false,
      () => true,
      (v) => calls.push(v)
    );
    expect(calls).toEqual([false]);
  });
});
