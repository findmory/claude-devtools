/**
 * ThemeStore - custom theme files in ~/.claude/claude-devtools-themes/<id>.json.
 *
 * The file name is the theme id. Built-in ids are reserved. Files that can't be read
 * or parsed are listed with their errors and never throw. Writes are atomic
 * (temp file, then rename), and a debounced folder watcher reports changes.
 */

import { BUILTIN_THEME_IDS, getBuiltinTheme, isBuiltinThemeId } from '@shared/theme/builtins';
import { slugifyThemeId, THEME_ID_RE } from '@shared/theme/ids';
import { importThemeText, type ThemeImportResult } from '@shared/theme/importTheme';
import { parseThemeFile } from '@shared/theme/schema';
import { summarizeTheme } from '@shared/theme/summary';
import { getErrorMessage } from '@shared/utils/errorHandling';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';

export const THEMES_DIR = path.join(os.homedir(), '.claude', 'claude-devtools-themes');
export const THEME_WATCH_DEBOUNCE_MS = 100;
export const MAX_THEME_FILE_BYTES = 2 * 1024 * 1024;
const NAME_MAX = 100;

export interface ThemeOpResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

interface LoadedFile {
  id: string;
  theme?: ThemeFile;
  /** Errors and warnings, shown together in the picker */
  problems: string[];
}

const ok = <T>(data: T): ThemeOpResult<T> => ({ success: true, data });
const fail = <T>(error: string): ThemeOpResult<T> => ({ success: false, error });

function compareNames(a: ThemeListEntry, b: ThemeListEntry): number {
  return a.name.localeCompare(b.name);
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= NAME_MAX ? trimmed : null;
}

export class ThemeStore {
  private watcher: fs.FSWatcher | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly dir: string = THEMES_DIR) {}

  get directory(): string {
    return this.dir;
  }

  /** Built-ins first, in their fixed order, then custom themes by name */
  async list(): Promise<ThemeListEntry[]> {
    const builtins = BUILTIN_THEME_IDS.map((id) => summarizeTheme(getBuiltinTheme(id)!, true));
    const custom = (await this.readAll()).map((file) =>
      file.theme
        ? summarizeTheme(file.theme, false, file.problems)
        : {
            id: file.id,
            name: `${file.id}.json`,
            builtIn: false,
            swatches: [],
            errors: file.problems,
          }
    );
    return [...builtins, ...custom.sort(compareNames)];
  }

  async get(id: string): Promise<ThemeFile | null> {
    const builtin = getBuiltinTheme(id);
    if (builtin) return builtin;
    if (!THEME_ID_RE.test(id)) return null;
    return (await this.load(id)).theme ?? null;
  }

  /** Validates and writes a custom theme. The id comes from the theme, or a slug of its name. */
  async save(input: unknown): Promise<ThemeOpResult<ThemeFile>> {
    const parsed = parseThemeFile(input);
    if (!parsed.theme || parsed.errors.length > 0) {
      return fail(parsed.errors.join('; ') || 'Invalid theme');
    }
    if (isBuiltinThemeId(parsed.theme.id)) {
      return fail(`"${parsed.theme.id}" is a built-in theme and can't be overwritten`);
    }
    return this.write(parsed.theme);
  }

  async delete(id: string): Promise<ThemeOpResult<null>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be deleted`);
    if (!THEME_ID_RE.test(id)) return fail('Invalid theme id');
    try {
      await fs.promises.unlink(this.fileFor(id));
      return ok(null);
    } catch (error) {
      return fail(`Could not delete theme: ${getErrorMessage(error)}`);
    }
  }

  /** Changes the display name only. The id and file name stay the same. */
  async rename(id: string, name: string): Promise<ThemeOpResult<ThemeFile>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be renamed`);
    const newName = cleanName(name);
    if (!newName) return fail(`Name must be 1 to ${NAME_MAX} characters`);
    const theme = THEME_ID_RE.test(id) ? (await this.load(id)).theme : undefined;
    if (!theme) return fail('Theme not found');
    return this.write({ ...theme, name: newName });
  }

  /**
   * Copies a theme under a new name and a fresh id.
   * follow-palette drops pinned `--` variables so palette edits reach every color.
   * exact keeps everything.
   */
  async duplicate(
    id: string,
    name: string,
    mode: ThemeDuplicateMode
  ): Promise<ThemeOpResult<ThemeFile>> {
    const newName = cleanName(name);
    if (!newName) return fail(`Name must be 1 to ${NAME_MAX} characters`);
    const source = await this.get(id);
    if (!source) return fail('Theme not found');
    const roles = Object.entries(source.roles ?? {}).filter(
      ([key]) => mode === 'exact' || !key.startsWith('--')
    );
    const copy: ThemeFile = {
      $schema: source.$schema,
      version: 1,
      id: slugifyThemeId(newName, await this.takenIds()),
      name: newName,
      palette: { ...source.palette },
      ...(roles.length > 0 ? { roles: Object.fromEntries(roles) } : {}),
      ...(source.regions ? { regions: structuredClone(source.regions) } : {}),
    };
    return this.write(copy);
  }

  /** Imports native or VS Code text as a new custom theme. */
  async importText(text: string): Promise<ThemeImportResult> {
    if (text.length > MAX_THEME_FILE_BYTES) {
      return { ok: false, errors: ['File is larger than 2 MB'], warnings: [] };
    }
    const result = importThemeText(text, await this.takenIds());
    if (!result.ok) return result;
    const written = await this.write(result.theme);
    if (!written.success) return { ok: false, errors: [written.error!], warnings: result.warnings };
    return result;
  }

  async importFile(filePath: string): Promise<ThemeImportResult> {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size > MAX_THEME_FILE_BYTES) {
        return { ok: false, errors: ['File is larger than 2 MB'], warnings: [] };
      }
      return await this.importText(await fs.promises.readFile(filePath, 'utf8'));
    } catch (error) {
      return {
        ok: false,
        errors: [`Could not read file: ${getErrorMessage(error)}`],
        warnings: [],
      };
    }
  }

  /** Writes a theme as native JSON to a path the user picked */
  async exportTo(id: string, filePath: string): Promise<ThemeOpResult<string>> {
    const theme = await this.get(id);
    if (!theme) return fail('Theme not found');
    try {
      await fs.promises.writeFile(filePath, JSON.stringify(theme, null, 2) + '\n', 'utf8');
      return ok(filePath);
    } catch (error) {
      return fail(`Could not write file: ${getErrorMessage(error)}`);
    }
  }

  /** Watches the folder. Bursts of changes are reported once. Returns false if it can't watch. */
  watch(onChange: () => void): boolean {
    this.unwatch();
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      this.watcher = fs.watch(this.dir, (_eventType, filename) => {
        if (filename && !filename.endsWith('.json')) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          onChange();
        }, THEME_WATCH_DEBOUNCE_MS);
      });
    } catch {
      this.watcher = null;
      return false;
    }
    this.watcher.on('error', () => this.unwatch());
    return true;
  }

  unwatch(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.watcher?.close();
    this.watcher = null;
  }

  // ---------------------------------------------------------------------------

  private fileFor(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }

  private async takenIds(): Promise<string[]> {
    // Lowercased file stems too: APFS and NTFS are case-insensitive, so `foo` must not overwrite `Foo.json`.
    let stems: string[] = [];
    try {
      stems = (await fs.promises.readdir(this.dir))
        .filter((n) => n.endsWith('.json'))
        .map((n) => n.slice(0, -'.json'.length).toLowerCase());
    } catch {
      // no directory yet
    }
    return [...BUILTIN_THEME_IDS, ...(await this.readAll()).map((f) => f.id), ...stems];
  }

  private async readAll(): Promise<LoadedFile[]> {
    let names: string[];
    try {
      names = await fs.promises.readdir(this.dir);
    } catch {
      return [];
    }
    const ids = names
      .filter((n) => n.endsWith('.json'))
      .map((n) => n.slice(0, -'.json'.length))
      .sort(compareCodeUnits);
    return Promise.all(ids.map((id) => this.load(id)));
  }

  private async load(id: string): Promise<LoadedFile> {
    if (!THEME_ID_RE.test(id)) {
      return { id, problems: [`File name "${id}.json" is not a valid theme id (a-z, 0-9, -)`] };
    }
    if (isBuiltinThemeId(id)) {
      return { id, problems: [`"${id}" is a built-in theme id. Rename the file to use it.`] };
    }
    let json: unknown;
    try {
      const file = this.fileFor(id);
      const stat = await fs.promises.stat(file);
      if (stat.size > MAX_THEME_FILE_BYTES) return { id, problems: ['File is larger than 2 MB'] };
      json = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'not valid JSON' : getErrorMessage(error);
      return { id, problems: [`Could not read file: ${reason}`] };
    }
    const parsed = parseThemeFile(json, { id });
    const problems = [...parsed.errors, ...parsed.warnings];
    const fileId = isPlainObject(json) ? json.id : undefined;
    if (fileId !== undefined && fileId !== id) {
      problems.push(`id ${JSON.stringify(fileId)} differs from the file name; using "${id}"`);
    }
    return { id, theme: parsed.theme, problems };
  }

  private async write(theme: ThemeFile): Promise<ThemeOpResult<ThemeFile>> {
    const target = this.fileFor(theme.id);
    const temp = path.join(this.dir, `.${theme.id}.${process.pid}.${Date.now()}.tmp`);
    try {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.writeFile(temp, JSON.stringify(theme, null, 2) + '\n', 'utf8');
      await fs.promises.rename(temp, target);
      return ok(theme);
    } catch (error) {
      await fs.promises.rm(temp, { force: true }).catch(() => undefined);
      return fail(`Could not save theme: ${getErrorMessage(error)}`);
    }
  }
}
