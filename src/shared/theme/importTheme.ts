// src/shared/theme/importTheme.ts
// One entry point for imported text: JSONC parse, format detection, VS Code conversion,
// then the native schema. Used by the main process for file and pasted imports.
import { parse, type ParseError, printParseErrorCode } from 'jsonc-parser';

import { importVscodeTheme } from './importers/vscode';
import { slugifyThemeId } from './ids';
import { parseThemeFile } from './schema';

import type { ThemeFile } from './types';

export type ThemeFormat = 'native' | 'vscode';

export const NOT_A_THEME = 'Not a theme file.';

export type ThemeImportResult =
  | {
      ok: true;
      theme: ThemeFile;
      format: ThemeFormat;
      warnings: string[];
      /** VS Code imports only: how many `colors` keys were used and how many had no match */
      stats?: { usedKeys: number; unmappedCount: number };
    }
  | { ok: false; errors: string[]; warnings: string[] };

const VSCODE_SCHEMA = 'vscode://schemas/color-theme';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** JSON with comments and trailing commas, as VS Code theme files are written */
export function parseJsonc(text: string): { value: unknown; errors: string[] } {
  const parseErrors: ParseError[] = [];
  const value: unknown = parse(text, parseErrors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  const errors = parseErrors.map(
    (e) => `Invalid JSON: ${printParseErrorCode(e.error)} at offset ${e.offset}`
  );
  return { value, errors };
}

/** `palette` means native. `colors`, `tokenColors` or the VS Code schema means VS Code. */
export function detectThemeFormat(value: unknown): ThemeFormat | null {
  if (!isPlainObject(value)) return null;
  if ('palette' in value) return 'native';
  if ('colors' in value || 'tokenColors' in value || value.$schema === VSCODE_SCHEMA) {
    return 'vscode';
  }
  return null;
}

/**
 * Imports theme text as a new custom theme. The id is always a fresh slug of the name
 * that is not in `taken`, so an import never overwrites an existing theme.
 * Any schema error fails the import; warnings are passed back to show the user.
 */
export function importThemeText(text: string, taken: Iterable<string>): ThemeImportResult {
  const { value, errors: jsonErrors } = parseJsonc(text);
  if (jsonErrors.length > 0) return { ok: false, errors: jsonErrors, warnings: [] };
  const format = detectThemeFormat(value);
  if (!format || !isPlainObject(value)) return { ok: false, errors: [NOT_A_THEME], warnings: [] };

  const rawName = typeof value.name === 'string' ? value.name.trim() : '';
  const id = slugifyThemeId(rawName, taken);

  if (format === 'native') {
    const parsed = parseThemeFile(value, { id });
    if (!parsed.theme || parsed.errors.length > 0) {
      return { ok: false, errors: parsed.errors, warnings: parsed.warnings };
    }
    return { ok: true, theme: parsed.theme, format, warnings: parsed.warnings };
  }

  const imported = importVscodeTheme(value, { id });
  const parsed = parseThemeFile(imported.theme, { id });
  const warnings = [...imported.warnings, ...parsed.warnings];
  if (!parsed.theme || parsed.errors.length > 0) {
    return { ok: false, errors: parsed.errors, warnings };
  }
  return {
    ok: true,
    theme: parsed.theme,
    format,
    warnings,
    stats: { usedKeys: imported.usedKeys.length, unmappedCount: imported.unmappedCount },
  };
}
