/**
 * IPC Handlers for custom theme files.
 *
 * Handlers:
 * - themes:list, themes:get: built-ins and files in ~/.claude/claude-devtools-themes/
 * - themes:save, themes:delete, themes:rename, themes:duplicate: custom themes only
 * - themes:import-text, themes:import-file: native or VS Code themes, saved under a fresh id
 * - themes:export-file: save dialog, writes native JSON
 * - themes:reveal: show a file from the themes folder in Finder or Explorer
 * Event:
 * - themes:changed: the folder changed (debounced), sent to every window
 */

import { BUILTIN_THEMES } from '@shared/theme/builtins';
import { THEME_ID_RE } from '@shared/theme/ids';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import { createLogger } from '@shared/utils/logger';
import { BrowserWindow, dialog, type IpcMain, type IpcMainInvokeEvent, shell } from 'electron';

import { type ThemeOpResult, ThemeStore } from '../services/infrastructure/ThemeStore';

import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';

const logger = createLogger('IPC:themes');

// Channel constants (mirrored in preload/constants/ipcChannels.ts)
const THEMES_LIST = 'themes:list';
const THEMES_GET = 'themes:get';
const THEMES_SAVE = 'themes:save';
const THEMES_DELETE = 'themes:delete';
const THEMES_RENAME = 'themes:rename';
const THEMES_DUPLICATE = 'themes:duplicate';
const THEMES_IMPORT_TEXT = 'themes:import-text';
const THEMES_IMPORT_FILE = 'themes:import-file';
const THEMES_EXPORT_FILE = 'themes:export-file';
const THEMES_REVEAL = 'themes:reveal';
const THEMES_CHANGED = 'themes:changed';
const STEM_MAX = 300;

const THEME_FILE_FILTERS: Electron.FileFilter[] = [
  { name: 'Theme files', extensions: ['json', 'jsonc'] },
];

let store = new ThemeStore();

export function initializeThemeHandlers(themeStore: ThemeStore = new ThemeStore()): void {
  store = themeStore;
}

/** A theme id from the renderer, or null */
export function parseThemeId(raw: unknown): string | null {
  return typeof raw === 'string' && THEME_ID_RE.test(raw) ? raw : null;
}

export function parseDuplicateMode(raw: unknown): ThemeDuplicateMode | null {
  return raw === 'follow-palette' || raw === 'exact' ? raw : null;
}

const invalid = <T>(what: string): ThemeOpResult<T> => ({
  success: false,
  error: `Invalid ${what}`,
});

function broadcastChange(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      if (!win.isDestroyed()) win.webContents.send(THEMES_CHANGED);
    } catch (error) {
      logger.error('Error sending themes:changed:', error);
    }
  }
}

async function handleList(): Promise<ThemeListEntry[]> {
  try {
    return await store.list();
  } catch (error) {
    logger.error('Error in themes:list:', error);
    return BUILTIN_THEMES.map((t) => summarizeTheme(t, true));
  }
}

async function handleGet(_event: IpcMainInvokeEvent, id: unknown): Promise<ThemeFile | null> {
  const themeId = parseThemeId(id);
  if (!themeId) return null;
  try {
    return await store.get(themeId);
  } catch (error) {
    logger.error(`Error in themes:get for ${themeId}:`, error);
    return null;
  }
}

async function handleSave(
  _event: IpcMainInvokeEvent,
  theme: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  if (typeof theme !== 'object' || theme === null) return invalid('theme');
  try {
    return await store.save(theme);
  } catch (error) {
    logger.error('Error in themes:save:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleDelete(_event: IpcMainInvokeEvent, id: unknown): Promise<ThemeOpResult<null>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  try {
    return await store.delete(themeId);
  } catch (error) {
    logger.error('Error in themes:delete:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleRename(
  _event: IpcMainInvokeEvent,
  id: unknown,
  name: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  if (typeof name !== 'string') return invalid('name');
  try {
    return await store.rename(themeId, name);
  } catch (error) {
    logger.error('Error in themes:rename:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleDuplicate(
  _event: IpcMainInvokeEvent,
  id: unknown,
  name: unknown,
  mode: unknown
): Promise<ThemeOpResult<ThemeFile>> {
  const themeId = parseThemeId(id);
  const duplicateMode = parseDuplicateMode(mode);
  if (!themeId) return invalid('theme id');
  if (typeof name !== 'string') return invalid('name');
  if (!duplicateMode) return invalid('duplicate mode');
  try {
    return await store.duplicate(themeId, name, duplicateMode);
  } catch (error) {
    logger.error('Error in themes:duplicate:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleImportText(
  _event: IpcMainInvokeEvent,
  text: unknown
): Promise<ThemeImportResult> {
  if (typeof text !== 'string') {
    return { ok: false, errors: ['Theme text must be a string'], warnings: [] };
  }
  try {
    return await store.importText(text);
  } catch (error) {
    logger.error('Error in themes:import-text:', error);
    return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
  }
}

async function handleImportFile(): Promise<ThemeImportResult | null> {
  try {
    const options: Electron.OpenDialogOptions = {
      title: 'Import Theme',
      buttonLabel: 'Import',
      properties: ['openFile'],
      filters: THEME_FILE_FILTERS,
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showOpenDialog(focused, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return await store.importFile(result.filePaths[0]);
  } catch (error) {
    logger.error('Error in themes:import-file:', error);
    return { ok: false, errors: [getErrorMessage(error)], warnings: [] };
  }
}

async function handleExportFile(
  _event: IpcMainInvokeEvent,
  id: unknown
): Promise<ThemeOpResult<string | null>> {
  const themeId = parseThemeId(id);
  if (!themeId) return invalid('theme id');
  try {
    if (!(await store.get(themeId))) return { success: false, error: 'Theme not found' };
    const options: Electron.SaveDialogOptions = {
      title: 'Export Theme',
      buttonLabel: 'Export',
      defaultPath: `${themeId}.json`,
      filters: THEME_FILE_FILTERS,
    };
    const focused = BrowserWindow.getFocusedWindow();
    const result = focused
      ? await dialog.showSaveDialog(focused, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { success: true, data: null };
    return await store.exportTo(themeId, result.filePath);
  } catch (error) {
    logger.error('Error in themes:export-file:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

async function handleReveal(
  _event: IpcMainInvokeEvent,
  stem: unknown
): Promise<ThemeOpResult<null>> {
  if (typeof stem !== 'string' || stem.length === 0 || stem.length > STEM_MAX) {
    return invalid('file name');
  }
  try {
    const filePath = await store.filePathFor(stem);
    if (!filePath) return { success: false, error: 'Theme file not found' };
    shell.showItemInFolder(filePath);
    return { success: true, data: null };
  } catch (error) {
    logger.error('Error in themes:reveal:', error);
    return { success: false, error: getErrorMessage(error) };
  }
}

export function registerThemeHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(THEMES_LIST, handleList);
  ipcMain.handle(THEMES_GET, handleGet);
  ipcMain.handle(THEMES_SAVE, handleSave);
  ipcMain.handle(THEMES_DELETE, handleDelete);
  ipcMain.handle(THEMES_RENAME, handleRename);
  ipcMain.handle(THEMES_DUPLICATE, handleDuplicate);
  ipcMain.handle(THEMES_IMPORT_TEXT, handleImportText);
  ipcMain.handle(THEMES_IMPORT_FILE, handleImportFile);
  ipcMain.handle(THEMES_EXPORT_FILE, handleExportFile);
  ipcMain.handle(THEMES_REVEAL, handleReveal);
  if (!store.watch(broadcastChange)) {
    logger.warn(`Could not watch themes folder: ${store.directory}`);
  }
  logger.info('Theme handlers registered');
}

export function removeThemeHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(THEMES_LIST);
  ipcMain.removeHandler(THEMES_GET);
  ipcMain.removeHandler(THEMES_SAVE);
  ipcMain.removeHandler(THEMES_DELETE);
  ipcMain.removeHandler(THEMES_RENAME);
  ipcMain.removeHandler(THEMES_DUPLICATE);
  ipcMain.removeHandler(THEMES_IMPORT_TEXT);
  ipcMain.removeHandler(THEMES_IMPORT_FILE);
  ipcMain.removeHandler(THEMES_EXPORT_FILE);
  ipcMain.removeHandler(THEMES_REVEAL);
  store.unwatch();
  logger.info('Theme handlers removed');
}
