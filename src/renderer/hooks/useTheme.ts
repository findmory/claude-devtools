import { useEffect, useMemo, useRef } from 'react';

import { DEFAULT_THEME_ID, findTheme, isBuiltinThemeId } from '@shared/theme/builtins';
import { buildThemeCss, resolveTheme } from '@shared/theme/resolve';
import { buildTypographyCss, sanitizeTypography, type Typography } from '@shared/theme/typography';
import { useShallow } from 'zustand/react/shallow';

import { useStore } from '../store';
import { applyThemeCss, splashColors, THEME_STYLE_ID } from '../utils/applyTheme';

import type { ThemeFile } from '@shared/theme/types';

const TRANSITION_MS = 250;

function useActiveThemeId(): string {
  return useStore((s) => {
    const id: unknown = s.appConfig?.appearance?.themeId;
    return typeof id === 'string' ? id : DEFAULT_THEME_ID;
  });
}

/**
 * Whether the active theme can be applied. Config must have loaded. A custom theme also
 * needs the theme list, or the app would paint Default Dark, cache it, then switch.
 */
export function isThemeReady(
  themeId: string,
  configLoaded: boolean,
  themesLoaded: boolean
): boolean {
  return configLoaded && (themesLoaded || isBuiltinThemeId(themeId));
}

/**
 * Apply a theme to the document once it is ready. `transitioning` is true only for a
 * real change after the first apply. Before it is ready nothing is written, so the
 * first-paint cache stays intact.
 */
export function syncTheme(
  theme: ThemeFile,
  typography: Typography,
  ready: boolean,
  hasApplied: boolean,
  doc: Document = document
): { applied: boolean; transitioning: boolean; isDark: boolean } {
  const resolved = resolveTheme(theme);
  if (!ready) return { applied: false, transitioning: false, isDark: resolved.isDarkBackground };
  const css = buildThemeCss(resolved) + buildTypographyCss(typography);
  const changed = doc.getElementById(THEME_STYLE_ID)?.textContent !== css;
  const transitioning = hasApplied && changed;
  if (transitioning) doc.body.classList.add('theme-transitioning');
  applyThemeCss(css, resolved.isDarkBackground, doc, splashColors(theme.id, resolved.vars));
  return { applied: true, transitioning, isDark: resolved.isDarkBackground };
}

/**
 * Body of the apply effect. The returned cleanup always clears the removal timer and the
 * `theme-transitioning` class, so a re-run inside the transition window (for example a
 * same-CSS refetch) can never leave the class on. A real change re-adds it via `syncTheme`.
 * The store is written only when the light/dark value differs.
 */
export function runThemeEffect(
  theme: ThemeFile,
  typography: Typography,
  ready: boolean,
  hasApplied: boolean,
  getIsDark: () => boolean,
  setIsDark: (isDark: boolean) => void,
  doc: Document = document
): { applied: boolean; cleanup: () => void } {
  const result = syncTheme(theme, typography, ready, hasApplied, doc);
  if (!result.applied) return { applied: false, cleanup: () => undefined };
  if (getIsDark() !== result.isDark) setIsDark(result.isDark);
  const timer = result.transitioning
    ? setTimeout(() => doc.body.classList.remove('theme-transitioning'), TRANSITION_MS)
    : undefined;
  return {
    applied: true,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer);
      doc.body.classList.remove('theme-transitioning');
    },
  };
}

/** The theme to paint: the live draft when it belongs to the active theme, else the saved file */
export function activeThemeFile(
  themeId: string,
  draft: ThemeFile | null,
  custom: readonly ThemeFile[]
): ThemeFile {
  return draft?.id === themeId ? draft : findTheme(themeId, custom);
}

/** Read the active theme id and its light/dark hint. Cheap: nothing is resolved here. */
export function useTheme(): { themeId: string; isDark: boolean } {
  const themeId = useActiveThemeId();
  const isDark = useStore((s) => s.activeThemeIsDark);
  return { themeId, isDark };
}

/** Apply the active theme to the document. Call once, in App. */
export function useApplyTheme(): void {
  const { appConfig, fetchConfig, customThemes, themeDraft, themesLoaded, setActiveThemeIsDark } =
    useStore(
      useShallow((s) => ({
        appConfig: s.appConfig,
        fetchConfig: s.fetchConfig,
        customThemes: s.customThemes,
        themeDraft: s.themeDraft,
        themesLoaded: s.themesLoaded,
        setActiveThemeIsDark: s.setActiveThemeIsDark,
      }))
    );
  const themeId = useActiveThemeId();
  const rawTypography = useStore((s) => s.appConfig?.appearance?.typography);
  const typography = useMemo(() => sanitizeTypography(rawTypography), [rawTypography]);

  useEffect(() => {
    if (!appConfig) void fetchConfig();
  }, [appConfig, fetchConfig]);

  const theme = useMemo(
    () => activeThemeFile(themeId, themeDraft, customThemes),
    [themeId, themeDraft, customThemes]
  );
  const ready = isThemeReady(themeId, appConfig !== null, themesLoaded);
  const hasAppliedRef = useRef(false);

  useEffect(() => {
    const run = runThemeEffect(
      theme,
      typography,
      ready,
      hasAppliedRef.current,
      () => useStore.getState().activeThemeIsDark,
      setActiveThemeIsDark
    );
    if (run.applied) hasAppliedRef.current = true;
    return run.cleanup;
  }, [theme, typography, ready, setActiveThemeIsDark]);
}
