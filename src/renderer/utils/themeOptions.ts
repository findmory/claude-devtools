/**
 * Helpers for the theme select and the import result shown under it.
 */

import { getErrorMessage } from '@shared/utils/errorHandling';

import type { ThemeActionResult } from '@renderer/store/slices/themeSlice';
import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeListEntry } from '@shared/theme/types';

/** Theme file messages come from user files, so the UI shows a bounded number of them. */
export const MAX_THEME_MESSAGES = 5;
export const MAX_THEME_MESSAGE_CHARS = 200;

export interface ThemeOption {
  value: string;
  label: string;
}

export interface ThemeFileProblem {
  id: string;
  name: string;
  errors: string[];
}

export interface ImportMessage {
  kind: 'success' | 'error';
  title: string;
  details: string[];
}

/**
 * Keep the first MAX_THEME_MESSAGES messages, cut each to MAX_THEME_MESSAGE_CHARS,
 * and add "+N more" when some were left out.
 */
export function capMessages(messages: readonly string[]): string[] {
  const shown = messages
    .slice(0, MAX_THEME_MESSAGES)
    .map((m) =>
      m.length > MAX_THEME_MESSAGE_CHARS ? `${m.slice(0, MAX_THEME_MESSAGE_CHARS)}…` : m
    );
  const hidden = messages.length - shown.length;
  return hidden > 0 ? [...shown, `+${hidden} more`] : shown;
}

/** Every usable theme, in list order (built-ins first). Files that failed to load are left out. */
export function buildThemeOptions(list: readonly ThemeListEntry[]): ThemeOption[] {
  const usable = list.filter((e) => e.swatches.length > 0);
  const counts = new Map<string, number>();
  for (const e of usable) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  return usable.map((e) => ({
    value: e.id,
    label: (counts.get(e.name) ?? 0) > 1 ? `${e.name} (${e.id})` : e.name,
  }));
}

/** Theme files with errors or warnings, to list under the select */
export function themeFileProblems(list: readonly ThemeListEntry[]): ThemeFileProblem[] {
  return list.flatMap((e) =>
    e.errors && e.errors.length > 0
      ? [{ id: e.id, name: e.name, errors: capMessages(e.errors) }]
      : []
  );
}

export function describeImportResult(result: ThemeImportResult): ImportMessage {
  if (!result.ok) {
    return {
      kind: 'error',
      title: 'Import failed',
      details: capMessages([...result.errors, ...result.warnings]),
    };
  }
  const stats = result.stats
    ? [`Used ${result.stats.usedKeys} VS Code colors. ${result.stats.unmappedCount} had no match.`]
    : [];
  return {
    kind: 'success',
    title: `Imported "${result.theme.name}"`,
    details: capMessages([...stats, ...result.warnings]),
  };
}

/** Note for a configured theme whose file is gone (not in the list at all, not even as a broken entry) */
export function missingThemeNote(themeId: string, list: readonly ThemeListEntry[]): string | null {
  if (list.some((e) => e.id === themeId)) return null;
  return `Theme file "${themeId}.json" not found. Using Default Dark.`;
}

/** Same cap as the main process store */
export const MAX_THEME_IMPORT_BYTES = 2 * 1024 * 1024;

/** Reads a file dropped on the Appearance tab */
export async function readDroppedThemeFile(
  file: Pick<File, 'size' | 'text'>
): Promise<{ text: string } | { error: string }> {
  if (file.size > MAX_THEME_IMPORT_BYTES) return { error: 'File is larger than 2 MB' };
  try {
    return { text: await file.text() };
  } catch (error) {
    return { error: `Could not read file: ${getErrorMessage(error)}` };
  }
}

export function actionMessage<T>(
  result: ThemeActionResult<T>,
  successTitle: string,
  failTitle: string
): ImportMessage {
  return result.ok
    ? { kind: 'success', title: successTitle, details: [] }
    : { kind: 'error', title: failTitle, details: capMessages([result.error]) };
}
