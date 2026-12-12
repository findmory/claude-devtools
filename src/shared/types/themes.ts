/**
 * Themes IPC API. Electron only: `window.electronAPI.themes` is undefined in browser mode,
 * where the renderer lists the bundled built-ins itself.
 */

import type { ThemeImportResult } from '../theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '../theme/types';

export interface ThemesAPI {
  /** Built-ins then custom themes, with swatches and per-file errors */
  list: () => Promise<ThemeListEntry[]>;
  /** A built-in or a usable custom theme; null when missing or unreadable */
  get: (id: string) => Promise<ThemeFile | null>;
  /** Writes a custom theme. Rejects built-in ids and invalid themes (throws). */
  save: (theme: ThemeFile) => Promise<ThemeFile>;
  delete: (id: string) => Promise<void>;
  /** Changes the display name only */
  rename: (id: string, name: string) => Promise<ThemeFile>;
  duplicate: (id: string, name: string, mode: ThemeDuplicateMode) => Promise<ThemeFile>;
  importFromText: (text: string) => Promise<ThemeImportResult>;
  /** Opens a file dialog. null when cancelled. */
  importFromFile: () => Promise<ThemeImportResult | null>;
  /** Opens a save dialog. Resolves to the written path, or null when cancelled. */
  exportToFile: (id: string) => Promise<string | null>;
  /** Shows a file from the themes folder in Finder or Explorer. Works for files that failed to load. */
  reveal: (stem: string) => Promise<void>;
  /** The themes folder changed. Returns an unsubscribe function. */
  onChange: (callback: () => void) => () => void;
}
