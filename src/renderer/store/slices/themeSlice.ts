/**
 * Theme slice - the theme list and custom theme files from main.
 *
 * In browser mode `api.themes` is undefined and only the bundled built-ins are listed.
 * `activeThemeIsDark` is set by useApplyTheme, so Mermaid and other readers don't
 * resolve the theme themselves.
 *
 * `themeDraft` holds live edits of one custom theme. useApplyTheme paints it over the saved
 * file. Edits are written after a short pause, and the draft is dropped once its write lands. The first version of each edited theme is kept
 * so Revert can restore it.
 */

import { api } from '@renderer/api';
import { BUILTIN_THEMES, isBuiltinThemeId } from '@shared/theme/builtins';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';

import type { AppState } from '../types';
import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';
import type { StateCreator } from 'zustand';

const logger = createLogger('Store:themes');

/** Pause after the last edit before the draft is written to its file */
export const THEME_AUTOSAVE_MS = 500;

export type ThemeSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export type ThemeActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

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

  /** Live edits of a custom theme. useApplyTheme paints it when it is the active theme. */
  themeDraft: ThemeFile | null;
  themeSaveStatus: ThemeSaveStatus;
  themeSaveError: string | null;
  /** Each edited theme as it was before its first edit in this Settings visit, for Revert */
  themeRevertSnapshots: Record<string, ThemeFile>;

  fetchThemes: () => Promise<void>;
  /** Opens the file dialog. null when cancelled or in browser mode. */
  importThemeFromFile: () => Promise<ThemeImportResult | null>;
  setActiveThemeIsDark: (isDark: boolean) => void;

  updateThemeDraft: (theme: ThemeFile) => void;
  flushThemeSave: () => Promise<void>;
  revertThemeEdits: (id: string) => Promise<void>;
  /** Call when Settings closes: saves a pending draft, then forgets the draft and snapshots */
  endThemeEditing: () => Promise<void>;
  duplicateTheme: (
    id: string,
    name: string,
    mode: ThemeDuplicateMode
  ) => Promise<ThemeActionResult<ThemeFile>>;
  renameTheme: (id: string, name: string) => Promise<ThemeActionResult<ThemeFile>>;
  deleteTheme: (id: string) => Promise<ThemeActionResult<null>>;
  /** Opens the save dialog. data is null when cancelled. */
  exportTheme: (id: string) => Promise<ThemeActionResult<string | null>>;
  /** null in browser mode */
  importThemeFromText: (text: string) => Promise<ThemeImportResult | null>;
  revealThemeFile: (stem: string) => Promise<ThemeActionResult<null>>;
}

function builtinEntries(): ThemeListEntry[] {
  return BUILTIN_THEMES.map((t) => summarizeTheme(t, true));
}

/** The first-paint script sets data-appearance before React loads */
function initialIsDark(): boolean {
  return typeof document === 'undefined' || document.documentElement.dataset.appearance !== 'light';
}

async function attempt<T>(fn: () => Promise<T>): Promise<ThemeActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    return { ok: false, error: getErrorMessage(error) };
  }
}

const NO_THEMES_API: ThemeActionResult<never> = {
  ok: false,
  error: 'Theme files are only available in the desktop app',
};

export const createThemeSlice: StateCreator<AppState, [], [], ThemeSlice> = (set, get) => {
  let fetchSeq = 0;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** The write that is running now, so flush, rename and delete can wait for it */
  let inflight: Promise<void> | null = null;

  const clearSaveTimer = (): void => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  };

  const releaseInflight = (done: Promise<void>): void => {
    if (inflight === done) inflight = null;
  };

  /**
   * Puts a file main just wrote into customThemes. A fetch that started earlier may not
   * have it yet, so that fetch is dropped. Callers fetch again after this.
   */
  const storeWritten = (file: ThemeFile, extra: (s: AppState) => Partial<AppState>): void => {
    fetchSeq++;
    set((s) => ({
      customThemes: [...s.customThemes.filter((t) => t.id !== file.id), file],
      themesLoading: false,
      ...extra(s),
    }));
  };

  const writeDraft = async (
    themes: NonNullable<typeof api.themes>,
    draft: ThemeFile
  ): Promise<void> => {
    try {
      const saved = await themes.save(draft);
      // A saved draft is dropped, so hand edits to the file show up again
      storeWritten(saved, (s) =>
        s.themeDraft === draft ? { themeDraft: null, themeSaveStatus: 'saved' as const } : {}
      );
      // The watcher event may have been dropped above, so fetch once more after the write
      void get().fetchThemes();
    } catch (error) {
      logger.error('Failed to save theme:', error);
      if (get().themeDraft === draft) {
        set({ themeSaveStatus: 'error', themeSaveError: getErrorMessage(error) });
      }
    }
  };

  /** Writes one draft. Status changes only while that draft is still the current one. */
  const saveDraft = (draft: ThemeFile): Promise<void> => {
    const themes = api.themes;
    if (!themes) return Promise.resolve();
    if (get().themeDraft === draft) set({ themeSaveStatus: 'saving', themeSaveError: null });
    const tracked: Promise<void> = writeDraft(themes, draft).finally(() =>
      releaseInflight(tracked)
    );
    inflight = tracked;
    return tracked;
  };

  /** Drops a theme's draft and snapshot, for example after it was deleted */
  const forget = (id: string): void => {
    const isDraft = get().themeDraft?.id === id;
    if (isDraft) clearSaveTimer();
    set((s) => {
      const snapshots = { ...s.themeRevertSnapshots };
      delete snapshots[id];
      return {
        themeRevertSnapshots: snapshots,
        customThemes: s.customThemes.filter((t) => t.id !== id),
        ...(isDraft
          ? { themeDraft: null, themeSaveStatus: 'idle' as const, themeSaveError: null }
          : {}),
      };
    });
  };

  return {
    themeList: builtinEntries(),
    customThemes: [],
    themesLoading: false,
    themesLoaded: false,
    themesError: null,
    activeThemeIsDark: initialIsDark(),
    themeDraft: null,
    themeSaveStatus: 'idle',
    themeSaveError: null,
    themeRevertSnapshots: {},

    fetchThemes: async () => {
      const seq = ++fetchSeq;
      const themes = api.themes;
      if (!themes) {
        set({
          themeList: builtinEntries(),
          customThemes: [],
          themesLoaded: true,
          themesError: null,
        });
        return;
      }
      set({ themesLoading: true });
      try {
        const list = await themes.list();
        const usable = list.filter((e) => !e.builtIn && e.swatches.length > 0);
        const files = await Promise.all(usable.map((e) => themes.get(e.id)));
        if (seq !== fetchSeq) return;
        set({
          themeList: list,
          customThemes: files.filter((t): t is ThemeFile => t !== null),
          themesLoading: false,
          themesLoaded: true,
          themesError: null,
        });
      } catch (error) {
        if (seq !== fetchSeq) return;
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

    updateThemeDraft: (theme) => {
      if (!api.themes || isBuiltinThemeId(theme.id)) return;
      const { themeDraft, themeSaveStatus, themeRevertSnapshots, customThemes } = get();
      // Switching to another theme: write the previous draft now
      if (themeDraft && themeDraft.id !== theme.id && themeSaveStatus === 'pending') {
        clearSaveTimer();
        void saveDraft(themeDraft);
      }
      const snapshots =
        theme.id in themeRevertSnapshots
          ? themeRevertSnapshots
          : {
              ...themeRevertSnapshots,
              [theme.id]:
                customThemes.find((t) => t.id === theme.id) ??
                (themeDraft?.id === theme.id ? themeDraft : theme),
            };
      set({
        themeDraft: theme,
        themeSaveStatus: 'pending',
        themeSaveError: null,
        themeRevertSnapshots: snapshots,
      });
      clearSaveTimer();
      saveTimer = setTimeout(() => {
        saveTimer = null;
        void get().flushThemeSave();
      }, THEME_AUTOSAVE_MS);
    },

    flushThemeSave: async () => {
      clearSaveTimer();
      const { themeDraft, themeSaveStatus } = get();
      if (themeDraft && themeSaveStatus === 'pending') {
        await saveDraft(themeDraft);
        return;
      }
      // Nothing pending, but a write may still be running
      if (inflight) await inflight;
    },

    revertThemeEdits: async (id) => {
      const snapshot = get().themeRevertSnapshots[id];
      if (!snapshot) return;
      // Another theme's pending draft must be written before it is replaced
      if (get().themeDraft?.id !== id) await get().flushThemeSave();
      clearSaveTimer();
      set({ themeDraft: snapshot, themeSaveStatus: 'pending', themeSaveError: null });
      await get().flushThemeSave();
    },

    endThemeEditing: async () => {
      await get().flushThemeSave();
      clearSaveTimer();
      set({
        themeDraft: null,
        themeRevertSnapshots: {},
        themeSaveStatus: 'idle',
        themeSaveError: null,
      });
    },

    duplicateTheme: async (id, name, mode) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      await get().flushThemeSave();
      const result = await attempt(() => themes.duplicate(id, name, mode));
      if (result.ok) {
        // The caller activates the copy next, so it must be listed now
        storeWritten(result.data, () => ({}));
        void get().fetchThemes();
      }
      return result;
    },

    renameTheme: async (id, name) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      await get().flushThemeSave();
      const result = await attempt(() => themes.rename(id, name));
      if (result.ok) {
        const newName = result.data.name;
        set((s) => ({
          themeDraft: s.themeDraft?.id === id ? { ...s.themeDraft, name: newName } : s.themeDraft,
          customThemes: s.customThemes.map((t) => (t.id === id ? { ...t, name: newName } : t)),
          // Revert must not bring the old name back
          themeRevertSnapshots:
            id in s.themeRevertSnapshots
              ? {
                  ...s.themeRevertSnapshots,
                  [id]: { ...s.themeRevertSnapshots[id], name: newName },
                }
              : s.themeRevertSnapshots,
        }));
        void get().fetchThemes();
      }
      return result;
    },

    deleteTheme: async (id) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      // Stop a pending autosave of this theme, or it could write the file again after the delete
      const heldBack = get().themeDraft?.id === id && get().themeSaveStatus === 'pending';
      if (heldBack) {
        clearSaveTimer();
        set({ themeSaveStatus: 'idle' });
      }
      // A running write must finish first, or it could bring the theme back into the list
      if (inflight) await inflight;
      const result = await attempt(async () => {
        await themes.delete(id);
        return null;
      });
      if (result.ok) {
        forget(id);
        void get().fetchThemes();
      } else if (heldBack && get().themeDraft?.id === id && get().themeSaveStatus === 'idle') {
        // The delete failed, so the held back edit still needs saving
        set({ themeSaveStatus: 'pending' });
        void get().flushThemeSave();
      }
      return result;
    },

    exportTheme: async (id) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      await get().flushThemeSave();
      return attempt(() => themes.exportToFile(id));
    },

    importThemeFromText: async (text) => {
      if (!api.themes) return null;
      try {
        return await api.themes.importFromText(text);
      } catch (error) {
        return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
      }
    },

    revealThemeFile: async (stem) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      return attempt(async () => {
        await themes.reveal(stem);
        return null;
      });
    },
  };
};
