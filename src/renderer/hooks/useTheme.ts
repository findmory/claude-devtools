import { useEffect, useMemo, useRef } from 'react';

import { DEFAULT_THEME_ID, resolveThemeById } from '@shared/theme/builtins';
import { buildThemeCss } from '@shared/theme/resolve';
import { useShallow } from 'zustand/react/shallow';

import { useStore } from '../store';
import { applyThemeCss } from '../utils/applyTheme';

const TRANSITION_MS = 250;

function useActiveThemeId(): string {
  return useStore((s) => {
    const id: unknown = s.appConfig?.appearance?.themeId;
    return typeof id === 'string' ? id : DEFAULT_THEME_ID;
  });
}

/**
 * Apply a theme to the document once config has loaded. Returns whether the
 * `theme-transitioning` class was added (only for switches after the first apply).
 * Before config loads nothing is written, so the first-paint cache stays intact.
 */
export function syncTheme(
  themeId: string,
  configLoaded: boolean,
  hasApplied: boolean,
  doc: Document = document
): { applied: boolean; transitioning: boolean } {
  if (!configLoaded) return { applied: false, transitioning: false };
  const resolved = resolveThemeById(themeId);
  if (hasApplied) doc.body.classList.add('theme-transitioning');
  applyThemeCss(buildThemeCss(resolved), resolved.isDarkBackground, doc);
  return { applied: true, transitioning: hasApplied };
}

/** Read the active theme. Safe to call anywhere. */
export function useTheme(): { themeId: string; isDark: boolean } {
  const themeId = useActiveThemeId();
  const isDark = useMemo(() => resolveThemeById(themeId).isDarkBackground, [themeId]);
  return { themeId, isDark };
}

/** Apply the active theme to the document. Call once, in App. */
export function useApplyTheme(): void {
  const { appConfig, fetchConfig } = useStore(
    useShallow((s) => ({ appConfig: s.appConfig, fetchConfig: s.fetchConfig }))
  );
  const themeId = useActiveThemeId();

  useEffect(() => {
    if (!appConfig) void fetchConfig();
  }, [appConfig, fetchConfig]);

  const hasAppliedRef = useRef(false);
  const configLoaded = appConfig !== null;

  useEffect(() => {
    const result = syncTheme(themeId, configLoaded, hasAppliedRef.current);
    if (!result.applied) return;
    hasAppliedRef.current = true;
    if (!result.transitioning) return;
    const timer = setTimeout(
      () => document.body.classList.remove('theme-transitioning'),
      TRANSITION_MS
    );
    return () => clearTimeout(timer);
  }, [themeId, configLoaded]);
}
