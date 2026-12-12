/**
 * Theme slice - the theme list and custom theme files from main.
 *
 * In browser mode `api.themes` is undefined and only the bundled built-ins are listed.
 * `activeThemeIsDark` is set by useApplyTheme, so Mermaid and other readers don't
 * resolve the theme themselves.
 */

import { api } from '@renderer/api';
import { BUILTIN_THEMES } from '@shared/theme/builtins';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';

import type { AppState } from '../types';
import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeFile, ThemeListEntry } from '@shared/theme/types';
import type { StateCreator } from 'zustand';

const logger = createLogger('Store:themes');

export interface ThemeSlice {
  /** Built-ins first, then custom themes, with swatches and file errors */
  themeList: ThemeListEntry[];
  /** Usable custom theme files, used to resolve the active theme */
  customThemes: ThemeFile[];
  themesLoading: boolean;
  /** True once the first fetch finished (or failed), so a custom active theme can be applied */
  themesLoaded: boolean;
  themesError: string | null;
  /** Light/dark hint of the applied theme */
  activeThemeIsDark: boolean;

  fetchThemes: () => Promise<void>;
  /** Opens the file dialog. null when cancelled or in browser mode. */
  importThemeFromFile: () => Promise<ThemeImportResult | null>;
  setActiveThemeIsDark: (isDark: boolean) => void;
}

function builtinEntries(): ThemeListEntry[] {
  return BUILTIN_THEMES.map((t) => summarizeTheme(t, true));
}

/** The first-paint script sets data-appearance before React loads */
function initialIsDark(): boolean {
  return typeof document === 'undefined' || document.documentElement.dataset.appearance !== 'light';
}

export const createThemeSlice: StateCreator<AppState, [], [], ThemeSlice> = (set) => ({
  themeList: builtinEntries(),
  customThemes: [],
  themesLoading: false,
  themesLoaded: false,
  themesError: null,
  activeThemeIsDark: initialIsDark(),

  fetchThemes: async () => {
    const themes = api.themes;
    if (!themes) {
      set({ themeList: builtinEntries(), customThemes: [], themesLoaded: true, themesError: null });
      return;
    }
    set({ themesLoading: true });
    try {
      const list = await themes.list();
      const usable = list.filter((e) => !e.builtIn && e.swatches.length > 0);
      const files = await Promise.all(usable.map((e) => themes.get(e.id)));
      set({
        themeList: list,
        customThemes: files.filter((t): t is ThemeFile => t !== null),
        themesLoading: false,
        themesLoaded: true,
        themesError: null,
      });
    } catch (error) {
      logger.error('Failed to load themes:', error);
      set({ themesLoading: false, themesLoaded: true, themesError: getErrorMessage(error) });
    }
  },

  importThemeFromFile: async () => {
    if (!api.themes) return null;
    try {
      return await api.themes.importFromFile();
    } catch (error) {
      return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
    }
  },

  setActiveThemeIsDark: (isDark) => set({ activeThemeIsDark: isDark }),
});
