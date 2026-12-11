import { useEffect, useMemo } from 'react';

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

  useEffect(() => {
    const resolved = resolveThemeById(themeId);
    document.body.classList.add('theme-transitioning');
    applyThemeCss(buildThemeCss(resolved), resolved.isDarkBackground);
    const timer = setTimeout(
      () => document.body.classList.remove('theme-transitioning'),
      TRANSITION_MS
    );
    return () => clearTimeout(timer);
  }, [themeId]);
}
