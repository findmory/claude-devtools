/**
 * ThemeStore - custom theme files in ~/.claude/claude-devtools-themes/<id>.json.
 *
 * The file name is the theme id. Built-in ids are reserved. Files that can't be read
 * or parsed are listed with their errors and never throw. Writes are atomic
 * (temp file, then rename) and run one at a time, in call order. A debounced folder
 * watcher reports changes, and it re-arms itself when the folder is deleted.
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
export const THEME_WATCH_REARM_MS = 1000;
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
  private retryTimer: NodeJS.Timeout | null = null;
  private onChange: (() => void) | null = null;
  /** Mutating operations run one at a time, in call order */
  private queue: Promise<unknown> = Promise.resolve();
  private tempSeq = 0;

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
  save(input: unknown): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.saveNow(input));
  }

  delete(id: string): Promise<ThemeOpResult<null>> {
    return this.exclusive(() => this.deleteNow(id));
  }

  /** Changes the display name only. The id, file name and every other key stay the same. */
  rename(id: string, name: string): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.renameNow(id, name));
  }

  /**
   * Copies a theme under a new name and a fresh id.
   * follow-palette drops pinned `--` variables so palette edits reach every color.
   * exact keeps everything.
   */
  duplicate(id: string, name: string, mode: ThemeDuplicateMode): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.duplicateNow(id, name, mode));
  }

  /** Imports native or VS Code text as a new custom theme. */
  importText(text: string): Promise<ThemeImportResult> {
    return this.exclusive(() => this.importTextNow(text));
  }

  private async duplicateNow(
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

  private async importTextNow(text: string): Promise<ThemeImportResult> {
    if (text.length > MAX_THEME_FILE_BYTES) {
      return { ok: false, errors: ['File is larger than 2 MB'], warnings: [] };
    }
    const result = importThemeText(text, await this.takenIds());
    if (!result.ok) return result;
    const written = await this.write(result.theme);
    if (!written.success) return { ok: false, errors: [written.error!], warnings: result.warnings };
    return result;
  }

  private async saveNow(input: unknown): Promise<ThemeOpResult<ThemeFile>> {
    const hasId = isPlainObject(input) && input.id !== undefined;
    const name = isPlainObject(input) && typeof input.name === 'string' ? input.name : 'theme';
    const parsed = hasId
      ? parseThemeFile(input)
      : parseThemeFile(input, { id: slugifyThemeId(name, await this.takenIds()) });
    if (!parsed.theme || parsed.errors.length > 0) {
      return fail(parsed.errors.join('; ') || 'Invalid theme');
    }
    if (isBuiltinThemeId(parsed.theme.id)) {
      return fail(`"${parsed.theme.id}" is a built-in theme and can't be overwritten`);
    }
    return this.write(parsed.theme);
  }

  private async deleteNow(id: string): Promise<ThemeOpResult<null>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be deleted`);
    if (!THEME_ID_RE.test(id)) return fail('Invalid theme id');
    try {
      await fs.promises.unlink(this.fileFor(id));
      return ok(null);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fail('Theme not found');
      return fail(`Could not delete theme: ${getErrorMessage(error)}`);
    }
  }

  private async renameNow(id: string, name: string): Promise<ThemeOpResult<ThemeFile>> {
    if (isBuiltinThemeId(id)) return fail(`"${id}" is a built-in theme and can't be renamed`);
    const newName = cleanName(name);
    if (!newName) return fail(`Name must be 1 to ${NAME_MAX} characters`);
    const theme = THEME_ID_RE.test(id) ? (await this.load(id)).theme : undefined;
    const raw = theme ? await this.readRaw(id) : null;
    if (!theme || !raw) return fail('Theme not found');
    const written = await this.writeJson(id, { ...raw, name: newName });
    return written.success ? ok({ ...theme, name: newName }) : fail(written.error!);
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

  /**
   * Absolute path of `<stem>.json` when that exact name is in the folder, else null.
   * Works for files the store can't load (bad name, built-in name), so the UI can show them.
   * Only names from the listing match, so a stem can't point outside the folder.
   */
  async filePathFor(stem: string): Promise<string | null> {
    let names: string[];
    try {
      names = await fs.promises.readdir(this.dir);
    } catch {
      return null;
    }
    const name = `${stem}.json`;
    return names.includes(name) ? path.join(this.dir, name) : null;
  }

  /** Watches the folder. Bursts of changes are reported once. Returns false if it can't watch. */
  watch(onChange: () => void): boolean {
    this.unwatch();
    this.onChange = onChange;
    return this.arm();
  }

  unwatch(): void {
    this.onChange = null;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.closeWatcher();
  }

  // ---------------------------------------------------------------------------

  /** Runs `fn` after every earlier exclusive call has settled */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private arm(): boolean {
    this.closeWatcher();
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      this.watcher = fs.watch(this.dir, (_eventType, filename) => {
        // A non-JSON name is ignored, unless the folder itself just went away
        if (filename && !filename.endsWith('.json') && fs.existsSync(this.dir)) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => this.fire(), THEME_WATCH_DEBOUNCE_MS);
      });
    } catch {
      this.watcher = null;
      return false;
    }
    this.watcher.on('error', () => this.rearmLater());
    return true;
  }

  private fire(): void {
    this.timer = null;
    if (!fs.existsSync(this.dir)) this.rearmLater();
    this.onChange?.();
  }

  /** Tries again until the folder can be watched, while someone is still listening */
  private rearmLater(): void {
    this.closeWatcher();
    if (this.retryTimer || !this.onChange) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.onChange && !this.arm()) this.rearmLater();
    }, THEME_WATCH_REARM_MS);
  }

  private closeWatcher(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.watcher?.close();
    this.watcher = null;
  }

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

  /** The file's JSON object as written, or null */
  private async readRaw(id: string): Promise<Record<string, unknown> | null> {
    try {
      const json: unknown = JSON.parse(await fs.promises.readFile(this.fileFor(id), 'utf8'));
      return isPlainObject(json) ? json : null;
    } catch {
      return null;
    }
  }

  private async write(theme: ThemeFile): Promise<ThemeOpResult<ThemeFile>> {
    const written = await this.writeJson(theme.id, theme);
    return written.success ? ok(theme) : fail(written.error!);
  }

  private async writeJson(id: string, value: unknown): Promise<ThemeOpResult<null>> {
    const target = this.fileFor(id);
    this.tempSeq += 1;
    const temp = path.join(this.dir, `.${id}.${process.pid}.${Date.now()}.${this.tempSeq}.tmp`);
    try {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.writeFile(temp, JSON.stringify(value, null, 2) + '\n', 'utf8');
      await fs.promises.rename(temp, target);
      return ok(null);
    } catch (error) {
      await fs.promises.rm(temp, { force: true }).catch(() => undefined);
      return fail(`Could not save theme: ${getErrorMessage(error)}`);
    }
  }
}
