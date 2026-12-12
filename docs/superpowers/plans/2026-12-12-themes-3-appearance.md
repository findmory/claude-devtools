# Themes Plan 3: Appearance Tab and Typography Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Settings → Appearance tab where users pick, duplicate, rename, delete, import, export and live-edit themes, plus global UI and code font settings.

**Architecture:** The editor always edits the active theme. Edits go into a `themeDraft` in the theme slice, `useApplyTheme` renders the draft live, and the slice autosaves it through `themes.save` after a 500 ms pause. Pure edit helpers live in `src/shared/theme/edit.ts`. Fonts are two config values (`appearance.typography.uiFont` and `codeFont`) emitted as `--font-ui` and `--font-code` next to the theme CSS, so they reach first paint too. Plan 2's carry-over fixes to the store, IPC and slice land first, because the editor saves often.

**Tech Stack:** Electron 40, React 18, TypeScript, Tailwind 3, Zustand, Vitest with happy-dom, lucide-react icons.

**Spec:** `docs/superpowers/specs/2026-12-11-themes-design.md` (sections "Appearance settings tab", "Typography", "Pinned variables"). **Plan 2 carry-over:** the "Carry-over" section at the end of `docs/superpowers/plans/2026-12-11-themes-2-files.md`.

## Global Constraints

- Branch `feat/themes-3-appearance`, from `main` after PR #21 (Plan 2) merged.
- Out of scope, decided 12-12-2026 (Mike): the Regions editor and per-region font and scale controls. They move to Plan 4. Do not add region UI or `typography.regions`.
- The Theme select leaves General. The new **Appearance** tab sits right after General in `SettingsTabs`.
- UI copy, verbatim: `Built-in theme. Duplicate to edit.`, `N colors are locked and ignore palette edits` (N is the count; `1 color is locked and ignores palette edits` for one), `Unpin all`, `Follow palette`, `Exact copy`, `Revert`.
- Edits apply live. Edits to a custom theme autosave after a 500 ms pause (`THEME_AUTOSAVE_MS = 500`). **Revert** restores the theme as it was when Settings opened.
- Built-in themes are read-only. Every editor input is disabled for them.
- Hex fields accept `#rgb`, `#rrggbb` and `#rrggbbaa`, with or without the leading `#`. `#rgba` (4 digits) is not accepted, to match `isHexColor` in `schema.ts`.
- Palette: 13 slots in `PALETTE_SLOTS` order. `background` and `foreground` are required and can't be cleared. An empty slot shows its fallback color, dimmed.
- Role names in `ROLE_KEYS` are a file format. Do not rename or add roles in this plan.
- Typography: `uiFont` and `codeFont` are `string | null`. `null` means the built-in stack. A value is at most 200 characters and must pass `isSafeCssValue`. The user's font goes first and the built-in stack follows it as a fallback.
- Browser mode (`api.themes` undefined): the tab lists built-ins, the editor is read-only, file actions are hidden, typography still works.
- Never touch the real `~/.claude`. Store tests use temp folders. Live checks use the isolated HOME from Task 11.
- Commands: always `pnpm`. Run single test files with `pnpm vitest run <file>` (a bare `vitest` misses the setup file). `pnpm lint` must report 0 errors. `pnpm typecheck` must pass.
- Imports: external packages, then path aliases (`@main`, `@renderer`, `@shared`), then relative. Renderer utils and hooks have no barrels; import files directly.
- Writing: plain short sentences in code comments and UI copy. No em dashes.
- Commit after each task with a conventional message and these trailer lines:

  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01SrxZQB6FUaMFdDmCaF5wNh
  ```

---

## File Structure

```text
src/main/services/infrastructure/ThemeStore.ts   # T1: serialized writes, unique temp names, save without id,
                                                 #     raw rename, ENOENT text, filePathFor, watcher re-arm
src/main/ipc/themes.ts                           # T2: themes:reveal, export checks the id first
src/preload/constants/ipcChannels.ts             # T2: THEMES_REVEAL
src/preload/index.ts                             # T2: themes.reveal
src/shared/types/themes.ts                       # T2: ThemesAPI.reveal
test/mocks/electronAPI.ts                        # T2: themes.reveal mock

src/shared/theme/summary.ts                      # T3: swatches as hex (never rgba)
src/shared/theme/edit.ts                         # T3 (new): pure edit helpers, role groups, field models
src/shared/theme/resolve.ts                      # T4: isSafeCssValue extracted from isSafePin
src/shared/theme/typography.ts                   # T4 (new): Typography, stacks, sanitize, CSS, suggestions
src/main/services/infrastructure/ConfigManager.ts# T4: appearance.typography default and merge
src/main/ipc/configValidation.ts                 # T4: appearance.typography validator
src/shared/types/notifications.ts                # T4: AppConfig.appearance.typography
src/renderer/index.css                           # T4: body uses var(--font-ui, …)
tailwind.config.js                               # T4: fontFamily sans/mono use the variables
src/renderer/hooks/useTheme.ts                   # T4: typography CSS; T5: draft wins over the file
src/renderer/components/terminal/xtermTheme.ts   # T4: readXtermFont
src/renderer/components/terminal/TerminalView.tsx# T4: code font, follows data-theme-rev
src/renderer/components/chat/UserChatGroup.tsx   # T4: inline mono font -> var(--font-code)
src/renderer/utils/pluginUiStyle.ts              # T4: --font-mono -> --font-code

src/renderer/store/slices/themeSlice.ts          # T5: fetch sequence, draft, autosave, revert, actions

src/renderer/components/settings/SettingsTabs.tsx              # T6: 'appearance' tab
src/renderer/components/settings/SettingsView.tsx              # T6: render AppearanceSection
src/renderer/components/settings/sections/GeneralSection.tsx   # T6: theme row removed
src/renderer/components/settings/sections/index.ts             # T6: export AppearanceSection
src/renderer/components/settings/hooks/useSettingsConfig.ts    # T4: SafeConfig typography
src/renderer/components/settings/hooks/useSettingsHandlers.ts  # T4: handleTypographyChange
src/renderer/components/settings/appearance/                   # new folder
├── AppearanceSection.tsx      # T6 shell, T7-T10 add parts; the only store-connected component
├── ThemePicker.tsx            # T6: rows with swatch strips, active mark
├── ThemeActions.tsx           # T7: Duplicate, Rename, Delete, Export, Import
├── DuplicateThemeForm.tsx     # T7
├── PasteThemeForm.tsx         # T7
├── ThemeProblems.tsx          # T7: file problems with Show file
├── ColorField.tsx             # T8: swatch, native picker, hex field
├── PaletteEditor.tsx          # T8
├── EditorStatus.tsx           # T8: built-in banner, save status, Revert
├── RoleField.tsx              # T9
├── AdvancedRoles.tsx          # T9: role groups and pinned variables
└── TypographyEditor.tsx       # T10
src/renderer/utils/themeOptions.ts               # T6-T7: picker helpers (moved logic stays here)

test/renderer/components/settings/appearance/render.ts   # T6 (new): createRoot + act helpers
```

---

### Task 1: ThemeStore hardening

Fixes from Plan 2's carry-over that matter once the editor saves often.

**Files:**
- Modify: `src/main/services/infrastructure/ThemeStore.ts`
- Test: `test/main/services/infrastructure/ThemeStore.test.ts`

**Interfaces:**
- Consumes: `slugifyThemeId`, `THEME_ID_RE` from `@shared/theme/ids`; `parseThemeFile` from `@shared/theme/schema`.
- Produces:
  - `ThemeStore.filePathFor(stem: string): Promise<string | null>`: the absolute path of `<stem>.json` when that exact name is in the folder listing, else `null`. Any stem works, valid id or not.
  - `ThemeStore.save(input)` with no `id` picks a fresh slug of the name. It never overwrites another theme.
  - `ThemeStore.delete(id)` returns `{ success: false, error: 'Theme not found' }` for a missing file.
  - `ThemeStore.rename(id, name)` rewrites the raw JSON with only `name` changed.
  - Writes run one at a time in call order. The watcher re-arms itself if the folder is deleted.
  - `export const THEME_WATCH_REARM_MS = 1000;`

- [ ] **Step 1: Write the failing tests**

Add these inside the existing `describe('ThemeStore', …)` block in `test/main/services/infrastructure/ThemeStore.test.ts`, after the last `it`. They reuse the block's `dir`, `store`, `write`, `settle` and `mine`.

```ts
  const readJson = (name: string): Record<string, unknown> =>
    JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>;

  it('runs concurrent duplicates one at a time so each gets its own id', async () => {
    await store.save(mine);
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => store.duplicate('mine', 'Copy', 'exact'))
    );
    expect(results.every((r) => r.success)).toBe(true);
    expect(results.map((r) => r.data!.id)).toEqual(['copy', 'copy-2', 'copy-3', 'copy-4']);
  });

  it('never reuses a temp file name, even within one millisecond', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const results = await Promise.all([
        store.save(mine),
        store.save({ ...mine, name: 'Mine 2' }),
      ]);
      expect(results.every((r) => r.success)).toBe(true);
    } finally {
      now.mockRestore();
    }
    expect(readJson('mine.json').name).toBe('Mine 2');
    expect(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });

  it('saves a theme without an id under a fresh slug', async () => {
    await store.save(mine);
    const { id: _id, ...noId } = mine;
    const result = await store.save(noId);
    expect(result.success).toBe(true);
    expect(result.data!.id).toBe('mine-2');
    expect(readJson('mine.json').name).toBe('Mine');
    expect(readJson('mine-2.json').name).toBe('Mine');
  });

  it('rename keeps keys the parser ignores', async () => {
    write(
      'raw.json',
      JSON.stringify({
        version: 1,
        name: 'Raw',
        palette: { background: '#000000', foreground: '#ffffff' },
        custom: { keep: true },
      })
    );
    const result = await store.rename('raw', 'Renamed');
    expect(result.success).toBe(true);
    expect(result.data!.name).toBe('Renamed');
    const file = readJson('raw.json');
    expect(file.name).toBe('Renamed');
    expect(file.custom).toEqual({ keep: true });
  });

  it('says "Theme not found" when deleting a missing theme', async () => {
    expect(await store.delete('nope')).toEqual({ success: false, error: 'Theme not found' });
  });

  it('finds the path of any listed file, valid id or not', async () => {
    write('Bad Name.json', '{}');
    write('default-dark.json', '{}');
    expect(await store.filePathFor('Bad Name')).toBe(path.join(dir, 'Bad Name.json'));
    expect(await store.filePathFor('default-dark')).toBe(path.join(dir, 'default-dark.json'));
    expect(await store.filePathFor('../secret')).toBeNull();
    expect(await store.filePathFor('missing')).toBeNull();
  });

  it('re-arms the watcher after the folder is deleted', async () => {
    const onChange = vi.fn();
    expect(store.watch(onChange)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
    await settle(1500);
    expect(fs.existsSync(dir)).toBe(true);
    onChange.mockClear();
    write('later.json', JSON.stringify(mine));
    await settle(500);
    expect(onChange).toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/main/services/infrastructure/ThemeStore.test.ts`
Expected: the new tests FAIL. Examples: duplicate ids collide, `store.filePathFor is not a function`, the delete error holds raw `ENOENT` text, `custom` is missing after rename.

- [ ] **Step 3: Implement**

In `ThemeStore.ts`:

1. Add the constant next to the others:

```ts
export const THEME_WATCH_REARM_MS = 1000;
```

2. Add private fields at the top of the class:

```ts
  private retryTimer: NodeJS.Timeout | null = null;
  private onChange: (() => void) | null = null;
  /** Mutating operations run one at a time, in call order */
  private queue: Promise<unknown> = Promise.resolve();
  private tempSeq = 0;
```

3. Add the queue helper in the private section:

```ts
  /** Runs `fn` after every earlier exclusive call has settled */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
```

4. Wrap the public mutating methods. Rename each current body to a private `…Now` method and make the public one call `this.exclusive(...)`:

```ts
  save(input: unknown): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.saveNow(input));
  }

  delete(id: string): Promise<ThemeOpResult<null>> {
    return this.exclusive(() => this.deleteNow(id));
  }

  rename(id: string, name: string): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.renameNow(id, name));
  }

  duplicate(id: string, name: string, mode: ThemeDuplicateMode): Promise<ThemeOpResult<ThemeFile>> {
    return this.exclusive(() => this.duplicateNow(id, name, mode));
  }

  importText(text: string): Promise<ThemeImportResult> {
    return this.exclusive(() => this.importTextNow(text));
  }
```

`importFile` stays public and unwrapped. It reads the file, then calls `this.importText(...)`, which queues. `exportTo` only reads the theme, so it is not queued.

5. `saveNow`: give a theme without an id a fresh slug.

```ts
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
```

6. `deleteNow`: plain words for a missing file.

```ts
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fail('Theme not found');
      return fail(`Could not delete theme: ${getErrorMessage(error)}`);
    }
```

7. `renameNow`: change only `name` in the raw JSON.

```ts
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

  /** The file's JSON object as written, or null */
  private async readRaw(id: string): Promise<Record<string, unknown> | null> {
    try {
      const json: unknown = JSON.parse(await fs.promises.readFile(this.fileFor(id), 'utf8'));
      return isPlainObject(json) ? json : null;
    } catch {
      return null;
    }
  }
```

8. Split `write` so rename can write raw JSON, and make temp names unique:

```ts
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
```

9. Add `filePathFor` as a public method after `exportTo`:

```ts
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
```

10. Replace `watch` and `unwatch` so the watcher re-arms:

```ts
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
```

Update the file's header comment: writes run one at a time, and the watcher re-arms when the folder is deleted.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/main/services/infrastructure/ThemeStore.test.ts test/main/ipc/themes.test.ts`
Expected: all PASS, old and new.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`
Expected: no type errors, 0 lint errors.

```bash
git add src/main/services/infrastructure/ThemeStore.ts test/main/services/infrastructure/ThemeStore.test.ts
git commit -m "fix(theme): serialize theme writes, re-arm the watcher, keep raw keys on rename"
```

---

### Task 2: IPC: reveal a theme file, check the id before exporting

**Files:**
- Modify: `src/main/ipc/themes.ts`
- Modify: `src/preload/constants/ipcChannels.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/shared/types/themes.ts`
- Modify: `test/mocks/electronAPI.ts`
- Modify: `src/CLAUDE.md` (Themes row: 10 → 11 methods, add `themes.reveal()`)
- Test: `test/main/ipc/themes.test.ts`

**Interfaces:**
- Consumes: `ThemeStore.filePathFor(stem)` from Task 1.
- Produces:
  - Channel `themes:reveal` (`THEMES_REVEAL`). Takes a file stem string (any listed file, valid id or not). Shows the file in Finder or Explorer. Returns `ThemeOpResult<null>`: `Theme file not found` when the stem is not in the folder, `Invalid file name` for a non-string or a string over 300 characters.
  - `ThemesAPI.reveal(stem: string): Promise<void>` (throws on failure, like `delete`).
  - `themes:export-file` returns `Theme not found` without opening a dialog when the id is unknown.

- [ ] **Step 1: Write the failing tests**

In `test/main/ipc/themes.test.ts`, add `showItemInFolder` to the hoisted mock and to the `electron` mock:

```ts
const electron = vi.hoisted(() => ({
  windows: [] as { isDestroyed: () => boolean; webContents: { send: ReturnType<typeof vi.fn> } }[],
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
  showItemInFolder: vi.fn(),
}));

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => electron.windows,
    getFocusedWindow: () => null,
  },
  dialog: { showOpenDialog: electron.showOpenDialog, showSaveDialog: electron.showSaveDialog },
  shell: { showItemInFolder: electron.showItemInFolder },
}));
```

Add `'themes:reveal'` to the channel list in the `registers and removes every channel` test. Then add, inside `describe('themes IPC', …)`:

```ts
  it('reveals any listed theme file and nothing else', async () => {
    const dir = path.join(root, 'claude-devtools-themes');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Bad Name.json'), '{}');
    electron.showItemInFolder.mockClear();

    expect(await call('themes:reveal', 'Bad Name')).toEqual({ success: true, data: null });
    expect(electron.showItemInFolder).toHaveBeenCalledWith(path.join(dir, 'Bad Name.json'));

    expect(await call('themes:reveal', 'missing')).toEqual({
      success: false,
      error: 'Theme file not found',
    });
    expect(await call('themes:reveal', 42)).toEqual({ success: false, error: 'Invalid file name' });
    expect(await call('themes:reveal', 'x'.repeat(301))).toEqual({
      success: false,
      error: 'Invalid file name',
    });
    expect(electron.showItemInFolder).toHaveBeenCalledTimes(1);
  });

  it('checks the theme exists before opening the export dialog', async () => {
    electron.showSaveDialog.mockClear();
    expect(await call('themes:export-file', 'nope')).toEqual({
      success: false,
      error: 'Theme not found',
    });
    expect(electron.showSaveDialog).not.toHaveBeenCalled();
  });
```

The test file's `beforeEach` creates `root` and passes a `ThemeStore` for `path.join(root, 'claude-devtools-themes')` to `initializeThemeHandlers`. If its folder name differs, use the folder that `beforeEach` passes.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/main/ipc/themes.test.ts`
Expected: FAIL. `themes:reveal` has no handler, and export opens the dialog for an unknown id.

- [ ] **Step 3: Implement**

`src/main/ipc/themes.ts`:

```ts
import { BrowserWindow, dialog, type IpcMain, type IpcMainInvokeEvent, shell } from 'electron';
```

```ts
const THEMES_REVEAL = 'themes:reveal';
const STEM_MAX = 300;
```

```ts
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
```

In `handleExportFile`, right after the id check:

```ts
  if (!(await store.get(themeId))) return { success: false, error: 'Theme not found' };
```

Register and remove `THEMES_REVEAL` with `handleReveal` next to the others. Add `themes:reveal` to the header comment's handler list.

`src/preload/constants/ipcChannels.ts`, after `THEMES_EXPORT_FILE`:

```ts
/** Show a theme file in Finder or Explorer */
export const THEMES_REVEAL = 'themes:reveal';
```

`src/shared/types/themes.ts`, after `exportToFile`:

```ts
  /** Shows a file from the themes folder in Finder or Explorer. Works for files that failed to load. */
  reveal: (stem: string) => Promise<void>;
```

`src/preload/index.ts`: import `THEMES_REVEAL` with the other theme channels and add to `themes`:

```ts
    reveal: async (stem: string): Promise<void> => {
      await invokeIpcWithResult<null>(THEMES_REVEAL, stem);
    },
```

`test/mocks/electronAPI.ts`: add `reveal: ReturnType<typeof vi.fn>;` to the `themes` type, and `reveal: vi.fn().mockResolvedValue(undefined),` to the mock object.

`src/CLAUDE.md`: in the IPC table, change the Themes row to `| Themes | 11 | \`themes.list()\`, \`themes.importFromFile()\`, \`themes.reveal()\`, \`themes.onChange()\` (optional, Electron only) |`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/main/ipc/themes.test.ts test/renderer/store/themeSlice.test.ts`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/main/ipc/themes.ts src/preload/constants/ipcChannels.ts src/preload/index.ts src/shared/types/themes.ts test/mocks/electronAPI.ts test/main/ipc/themes.test.ts src/CLAUDE.md
git commit -m "feat(theme): reveal theme files and check ids before export"
```

---

### Task 3: Shared edit helpers, hex swatches and test gaps

Pure functions the editor uses. No UI yet.

**Files:**
- Modify: `src/shared/theme/summary.ts`
- Create: `src/shared/theme/edit.ts`
- Test: `test/shared/theme/edit.test.ts` (new)
- Test: `test/shared/theme/summary.test.ts` (new)
- Test: `test/shared/theme/roles.test.ts` (add the `surface.hover` fallback cases)
- Test: `test/shared/theme/schema.test.ts` (add hostile input cases)

**Interfaces:**
- Consumes: `resolvePalette`, `isPaletteSlot` (`palette.ts`); `deriveRoles`, `isRoleKey`, `ROLE_KEYS`, `RoleKey` (`roles.ts`); `toHex`, `parseColor` (`color.ts`); `isHexColor` (`schema.ts`); `PALETTE_SLOTS`, `PaletteSlot`, `ThemeFile` (`types.ts`).
- Produces (all exported from `src/shared/theme/edit.ts`):
  - `REQUIRED_PALETTE_SLOTS: readonly PaletteSlot[]` = `['background', 'foreground']`
  - `ROLE_GROUPS: readonly { id: string; label: string; keys: readonly RoleKey[] }[]`: every role key exactly once
  - `normalizeHexInput(text: string): string | null`: `'#AbC'`, `'abc'`, `'#aabbcc'`, `'#aabbcc80'` → lowercase with `#`; anything else → `null`
  - `pickerHex(color: string): string`: `#rrggbb` for `<input type="color">`; falls back to `#000000`
  - `withPickerValue(picked: string, previous: string | null): string`: the picked `#rrggbb` plus the alpha of `previous` when it had one
  - `interface PaletteFieldModel { slot: PaletteSlot; value: string | null; effective: string; required: boolean }`
  - `paletteFields(theme: ThemeFile): PaletteFieldModel[]` (13 entries, `PALETTE_SLOTS` order, `effective` as `toHex`)
  - `interface RoleFieldModel { key: RoleKey; value: string | null; effective: string }`
  - `roleFields(theme: ThemeFile): Map<RoleKey, RoleFieldModel>` (`effective` as `toHex`)
  - `interface PinnedVariable { name: string; value: string }`
  - `pinnedVariables(theme: ThemeFile): PinnedVariable[]` (sorted by name)
  - `setPaletteSlot(theme: ThemeFile, slot: PaletteSlot, value: string | null): ThemeFile`: `null` clears an optional slot; required slots ignore `null`
  - `setRole(theme: ThemeFile, key: RoleKey, value: string | null): ThemeFile`: `null` removes the key; drops `roles` when it ends up empty
  - `unpinVariable(theme: ThemeFile, name: string): ThemeFile`
  - `unpinAll(theme: ThemeFile): ThemeFile`
  - `lockedColorsMessage(count: number): string`
  - `defaultDuplicateName(name: string): string` → `` `${name} copy` ``, cut to 100 characters
- `themeSwatches` returns lowercase hex only (`#rrggbb` or `#rrggbbaa`).

- [ ] **Step 1: Write the failing tests**

`test/shared/theme/edit.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import {
  defaultDuplicateName,
  lockedColorsMessage,
  normalizeHexInput,
  paletteFields,
  pickerHex,
  pinnedVariables,
  ROLE_GROUPS,
  roleFields,
  setPaletteSlot,
  setRole,
  unpinAll,
  unpinVariable,
  withPickerValue,
} from '../../../src/shared/theme/edit';
import { ROLE_KEYS } from '../../../src/shared/theme/roles';

import type { ThemeFile } from '../../../src/shared/theme/types';

const base: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0', red: '#ff0000' },
  roles: { accent: 'red', '--prose-body': '#eeeeee', '--color-text': '#ffffff' },
};

describe('normalizeHexInput', () => {
  it('accepts 3, 6 and 8 digits with or without #', () => {
    expect(normalizeHexInput('#AbC')).toBe('#abc');
    expect(normalizeHexInput('abc')).toBe('#abc');
    expect(normalizeHexInput(' #AABBCC ')).toBe('#aabbcc');
    expect(normalizeHexInput('aabbcc80')).toBe('#aabbcc80');
  });

  it('rejects anything else', () => {
    for (const bad of ['', '#', '#abcd', '#abcde', 'red', 'rgb(1,2,3)', '#gggggg', '#aabbccdd00']) {
      expect(normalizeHexInput(bad)).toBeNull();
    }
  });
});

describe('picker helpers', () => {
  it('gives the color input plain #rrggbb', () => {
    expect(pickerHex('#abc')).toBe('#aabbcc');
    expect(pickerHex('#aabbcc80')).toBe('#aabbcc');
    expect(pickerHex('not a color')).toBe('#000000');
  });

  it('keeps the previous alpha when the picker changes the color', () => {
    expect(withPickerValue('#112233', '#aabbcc80')).toBe('#11223380');
    expect(withPickerValue('#112233', '#aabbcc')).toBe('#112233');
    expect(withPickerValue('#112233', null)).toBe('#112233');
  });
});

describe('ROLE_GROUPS', () => {
  it('lists every role exactly once', () => {
    const keys = ROLE_GROUPS.flatMap((g) => g.keys);
    expect([...keys].sort()).toEqual([...ROLE_KEYS].sort());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('paletteFields', () => {
  it('lists 13 slots with explicit values and fallbacks', () => {
    const fields = paletteFields(base);
    expect(fields).toHaveLength(13);
    expect(fields[0]).toEqual({
      slot: 'background',
      value: '#101010',
      effective: '#101010',
      required: true,
    });
    const orange = fields.find((f) => f.slot === 'orange')!;
    expect(orange.value).toBeNull();
    expect(orange.required).toBe(false);
    expect(orange.effective).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('roleFields', () => {
  it('shows explicit values and derived colors', () => {
    const roles = roleFields(base);
    expect(roles.get('accent')).toEqual({ key: 'accent', value: 'red', effective: '#ff0000' });
    expect(roles.get('link')!.value).toBeNull();
    expect(roles.size).toBe(ROLE_KEYS.length);
  });
});

describe('edits', () => {
  it('sets and clears optional palette slots without touching the input', () => {
    const next = setPaletteSlot(base, 'green', '#00ff00');
    expect(next.palette.green).toBe('#00ff00');
    expect(base.palette.green).toBeUndefined();
    expect(setPaletteSlot(next, 'green', null).palette).not.toHaveProperty('green');
  });

  it('never clears background or foreground', () => {
    expect(setPaletteSlot(base, 'background', null)).toBe(base);
    expect(setPaletteSlot(base, 'foreground', null)).toBe(base);
  });

  it('sets and removes roles, dropping an empty roles object', () => {
    const plain: ThemeFile = { ...base, roles: { accent: 'red' } };
    expect(setRole(plain, 'link', 'cyan').roles).toEqual({ accent: 'red', link: 'cyan' });
    expect(setRole(plain, 'accent', null)).not.toHaveProperty('roles');
  });

  it('lists, unpins one and unpins all pinned variables', () => {
    expect(pinnedVariables(base)).toEqual([
      { name: '--color-text', value: '#ffffff' },
      { name: '--prose-body', value: '#eeeeee' },
    ]);
    expect(unpinVariable(base, '--prose-body').roles).toEqual({
      accent: 'red',
      '--color-text': '#ffffff',
    });
    expect(unpinAll(base).roles).toEqual({ accent: 'red' });
    expect(unpinAll({ ...base, roles: { '--x': '1px' } })).not.toHaveProperty('roles');
  });
});

describe('copy', () => {
  it('words the locked colors banner', () => {
    expect(lockedColorsMessage(1)).toBe('1 color is locked and ignores palette edits');
    expect(lockedColorsMessage(126)).toBe('126 colors are locked and ignore palette edits');
  });

  it('names a duplicate', () => {
    expect(defaultDuplicateName('Dracula')).toBe('Dracula copy');
    expect(defaultDuplicateName('x'.repeat(100))).toHaveLength(100);
  });
});
```

`test/shared/theme/summary.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { themeSwatches } from '../../../src/shared/theme/summary';

describe('themeSwatches', () => {
  it('returns lowercase hex, never rgba, for translucent colors', () => {
    const swatches = themeSwatches({
      version: 1,
      id: 't',
      name: 'T',
      palette: { background: '#101010', foreground: '#F0F0F0', purple: '#bd93f980' },
    });
    expect(swatches).toHaveLength(8);
    for (const s of swatches) expect(s).toMatch(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/);
    expect(swatches[2]).toBe('#bd93f980');
  });
});
```

Add to `test/shared/theme/roles.test.ts` (use the file's existing imports of `deriveRoles` and `resolvePalette`. Add `formatColor` from `color.ts` if it is missing):

```ts
describe('surface.hover fallbacks', () => {
  it('uses selection when currentLine is missing', () => {
    const palette = resolvePalette({
      background: '#101010',
      foreground: '#f0f0f0',
      selection: '#334455',
    });
    expect(formatColor(deriveRoles(palette, {})['surface.hover'])).toBe('#334455');
  });

  it('uses the derived selection when both are missing', () => {
    const palette = resolvePalette({ background: '#101010', foreground: '#f0f0f0' });
    const roles = deriveRoles(palette, {});
    expect(formatColor(roles['surface.hover'])).toBe(formatColor(palette.selection));
  });
});
```

Add to `test/shared/theme/schema.test.ts` (use its existing `parseThemeFile` import):

```ts
describe('hostile input', () => {
  const palette = { background: '#000000', foreground: '#ffffff' };

  it('does not pollute prototypes through __proto__ keys', () => {
    const input: unknown = JSON.parse(
      '{"name":"X","palette":{"background":"#000000","foreground":"#ffffff","__proto__":{"polluted":1}},' +
        '"roles":{"__proto__":{"polluted":1}},"regions":{"__proto__":{"polluted":1}}}'
    );
    const result = parseThemeFile(input);
    expect(result.theme).toBeDefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'palette.__proto__: unknown slot ignored',
        'roles.__proto__: unknown role ignored',
        'regions.__proto__: unknown region ignored',
      ])
    );
  });

  it('rejects names over 100 characters', () => {
    const result = parseThemeFile({ name: 'x'.repeat(101), palette });
    expect(result.theme).toBeUndefined();
    expect(result.errors).toContain('name is longer than 100 characters');
  });

  it('reports roles that are not an object', () => {
    for (const roles of [[], 'accent', 1]) {
      const result = parseThemeFile({ name: 'X', palette, roles });
      expect(result.errors).toContain('roles must be an object');
      expect(result.theme?.roles).toBeUndefined();
    }
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/shared/theme/edit.test.ts test/shared/theme/summary.test.ts test/shared/theme/roles.test.ts test/shared/theme/schema.test.ts`
Expected: `edit.test.ts` fails to import. The summary test fails on the rgba swatch. The roles and schema additions should already PASS: they pin current behavior. If one fails, report it as a concern. Do not change `roles.ts` or `schema.ts` to make it pass.

- [ ] **Step 3: Implement**

`src/shared/theme/summary.ts`: import `toHex` instead of `formatColor`, and use it in `themeSwatches`:

```ts
import { toHex } from './color';
```

```ts
/** Lowercase hex (`#rrggbb`, or `#rrggbbaa` when translucent), so swatches and color inputs never see rgba() */
export function themeSwatches(theme: ThemeFile): string[] {
  const palette = resolvePalette(theme.palette);
  return SWATCH_SLOTS.map((slot) => toHex(palette[slot]));
}
```

Also update the `swatches` doc comment in `src/shared/theme/types.ts` to say "lowercase hex".

`src/shared/theme/edit.ts`:

```ts
/**
 * Pure helpers for the Appearance editor. Every edit returns a new ThemeFile.
 */

import { parseColor, toHex } from './color';
import { resolvePalette } from './palette';
import { deriveRoles, isRoleKey, ROLE_KEYS, type RoleKey } from './roles';
import { isHexColor } from './schema';
import { PALETTE_SLOTS, type PaletteSlot, type ThemeFile } from './types';

const NAME_MAX = 100;

export const REQUIRED_PALETTE_SLOTS: readonly PaletteSlot[] = ['background', 'foreground'];

const isRequired = (slot: PaletteSlot): boolean => REQUIRED_PALETTE_SLOTS.includes(slot);

const ansi = ROLE_KEYS.filter((k) => k.startsWith('ansi.'));

export const ROLE_GROUPS: readonly { id: string; label: string; keys: readonly RoleKey[] }[] = [
  {
    id: 'surfaces',
    label: 'Surfaces',
    keys: ['surface.base', 'surface.raised', 'surface.overlay', 'surface.sidebar', 'surface.hover'],
  },
  { id: 'text', label: 'Text', keys: ['text.primary', 'text.secondary', 'text.muted'] },
  { id: 'borders', label: 'Borders', keys: ['border.subtle', 'border.default', 'border.emphasis'] },
  {
    id: 'status',
    label: 'Accent and status',
    keys: ['accent', 'link', 'error', 'warning', 'success', 'info'],
  },
  {
    id: 'content',
    label: 'Content and messages',
    keys: ['code.bg', 'card.bg', 'user.bg', 'user.text', 'user.border', 'composer.accent'],
  },
  {
    id: 'highlight',
    label: 'Selection and highlight',
    keys: ['highlight', 'selection', 'search.highlight', 'search.highlightActive'],
  },
  { id: 'syntax', label: 'Syntax', keys: ROLE_KEYS.filter((k) => k.startsWith('syntax.')) },
  { id: 'diff', label: 'Diff', keys: ROLE_KEYS.filter((k) => k.startsWith('diff.')) },
  { id: 'ansi', label: 'Terminal colors', keys: ansi },
];

const HEX_BODY_RE = /^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** `#rgb`, `#rrggbb` or `#rrggbbaa`, with or without `#`, as lowercase with `#`. Else null. */
export function normalizeHexInput(text: string): string | null {
  const body = text.trim().replace(/^#/, '');
  return HEX_BODY_RE.test(body) ? `#${body.toLowerCase()}` : null;
}

/** `#rrggbb` for `<input type="color">`, which can't show alpha */
export function pickerHex(color: string): string {
  const parsed = parseColor(color);
  return parsed ? toHex({ ...parsed, a: 1 }) : '#000000';
}

/** The picked color, keeping the alpha the previous value had */
export function withPickerValue(picked: string, previous: string | null): string {
  const prev = previous ? normalizeHexInput(previous) : null;
  return prev && prev.length === 9 ? `${picked.toLowerCase()}${prev.slice(7)}` : picked.toLowerCase();
}

export interface PaletteFieldModel {
  slot: PaletteSlot;
  /** The value in the file, or null when the slot uses its fallback */
  value: string | null;
  /** The color in use, as lowercase hex */
  effective: string;
  required: boolean;
}

export function paletteFields(theme: ThemeFile): PaletteFieldModel[] {
  const resolved = resolvePalette(theme.palette);
  return PALETTE_SLOTS.map((slot) => ({
    slot,
    value: theme.palette[slot] ?? null,
    effective: toHex(resolved[slot]),
    required: isRequired(slot),
  }));
}

function explicitRoles(theme: ThemeFile): Partial<Record<RoleKey, string>> {
  const explicit: Partial<Record<RoleKey, string>> = {};
  for (const [key, value] of Object.entries(theme.roles ?? {})) {
    if (isRoleKey(key)) explicit[key] = value;
  }
  return explicit;
}

export interface RoleFieldModel {
  key: RoleKey;
  /** The value in the file (hex, palette slot or role key), or null when derived */
  value: string | null;
  effective: string;
}

export function roleFields(theme: ThemeFile): Map<RoleKey, RoleFieldModel> {
  const explicit = explicitRoles(theme);
  const roles = deriveRoles(resolvePalette(theme.palette), explicit);
  return new Map(
    ROLE_KEYS.map((key) => [key, { key, value: explicit[key] ?? null, effective: toHex(roles[key]) }])
  );
}

export interface PinnedVariable {
  name: string;
  value: string;
}

export function pinnedVariables(theme: ThemeFile): PinnedVariable[] {
  return Object.entries(theme.roles ?? {})
    .filter(([key]) => key.startsWith('--'))
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

function withRoles(theme: ThemeFile, roles: Record<string, string>): ThemeFile {
  const { roles: _old, ...rest } = theme;
  return Object.keys(roles).length > 0 ? { ...rest, roles } : rest;
}

export function setPaletteSlot(
  theme: ThemeFile,
  slot: PaletteSlot,
  value: string | null
): ThemeFile {
  if (value === null) {
    if (isRequired(slot)) return theme;
    const palette = { ...theme.palette };
    delete palette[slot];
    return { ...theme, palette };
  }
  if (!isHexColor(value)) return theme;
  return { ...theme, palette: { ...theme.palette, [slot]: value } };
}

export function setRole(theme: ThemeFile, key: RoleKey, value: string | null): ThemeFile {
  const roles = { ...(theme.roles ?? {}) };
  if (value === null) delete roles[key];
  else roles[key] = value;
  return withRoles(theme, roles);
}

export function unpinVariable(theme: ThemeFile, name: string): ThemeFile {
  const roles = { ...(theme.roles ?? {}) };
  delete roles[name];
  return withRoles(theme, roles);
}

export function unpinAll(theme: ThemeFile): ThemeFile {
  const roles = Object.fromEntries(
    Object.entries(theme.roles ?? {}).filter(([key]) => !key.startsWith('--'))
  );
  return withRoles(theme, roles);
}

export function lockedColorsMessage(count: number): string {
  return count === 1
    ? '1 color is locked and ignores palette edits'
    : `${count} colors are locked and ignore palette edits`;
}

export function defaultDuplicateName(name: string): string {
  return `${name} copy`.slice(0, NAME_MAX);
}
```

If `delete palette[slot]` or `delete roles[key]` trips `@typescript-eslint/no-dynamic-delete`, build the object with `Object.fromEntries(Object.entries(...).filter(...))` instead. Keep the behavior.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/shared/theme/`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/shared/theme/edit.ts src/shared/theme/summary.ts src/shared/theme/types.ts test/shared/theme/edit.test.ts test/shared/theme/summary.test.ts test/shared/theme/roles.test.ts test/shared/theme/schema.test.ts
git commit -m "feat(theme): pure edit helpers and hex-only swatches"
```

---
### Task 4: Typography engine and config

Global UI and code fonts, stored in config, emitted with the theme CSS. No settings UI yet (Task 10).

**Files:**
- Create: `src/shared/theme/cssValue.ts`
- Modify: `src/shared/theme/resolve.ts` (use `isSafeCssValue`)
- Create: `src/shared/theme/typography.ts`
- Modify: `src/main/services/infrastructure/ConfigManager.ts`
- Modify: `src/main/ipc/configValidation.ts`
- Modify: `src/shared/types/notifications.ts`
- Modify: `src/renderer/index.css`
- Modify: `tailwind.config.js`
- Modify: `src/renderer/hooks/useTheme.ts`
- Modify: `src/renderer/components/terminal/xtermTheme.ts`, `src/renderer/components/terminal/TerminalView.tsx`
- Modify: `src/renderer/components/chat/UserChatGroup.tsx`, `src/renderer/utils/pluginUiStyle.ts`
- Modify: `src/renderer/components/settings/hooks/useSettingsConfig.ts`, `src/renderer/components/settings/hooks/useSettingsHandlers.ts`
- Test: `test/shared/theme/typography.test.ts` (new)
- Test: `test/main/ipc/configValidation.test.ts`
- Test: `test/main/services/infrastructure/ConfigManager.typography.test.ts` (new)
- Test: `test/renderer/hooks/useTheme.test.ts`
- Test: `test/renderer/components/terminal/xtermTheme.test.ts`

**Interfaces:**
- Produces (`src/shared/theme/cssValue.ts`):
  - `isSafeCssValue(value: string, max: number): boolean`: the value rules `isSafePin` used: non-empty after trim, at most `max` characters, none of `{ } ; < > \ @` or `/*`, no ASCII control characters, none of `url(` `image(` `image-set(` `cross-fade(` `element(` `src(`, balanced quotes and parens.
  - `isSafePin(name, value)` in `resolve.ts` keeps its name, signature and behavior and now calls `isSafeCssValue(value, 200)`.
- Produces (`src/shared/theme/typography.ts`):
  - `interface Typography { uiFont: string | null; codeFont: string | null }`
  - `DEFAULT_TYPOGRAPHY: Typography` (both `null`)
  - `FONT_VALUE_MAX = 200`
  - `DEFAULT_UI_FONT_STACK`, `DEFAULT_CODE_FONT_STACK` (strings, below)
  - `isSafeFontFamily(value: unknown): value is string`
  - `sanitizeTypography(raw: unknown): Typography`: unsafe or missing values become `null`
  - `fontStack(font: string | null, fallback: string): string`
  - `buildTypographyCss(typography: Typography): string`
  - `UI_FONT_SUGGESTIONS: readonly string[]`, `CODE_FONT_SUGGESTIONS: readonly string[]`
- Config: `AppConfig['appearance']` gains `typography: Typography` (main) and `typography?: Typography` (shared `AppConfig` in `notifications.ts`). `config.update('appearance', { typography })` takes the full object, both keys required.
- `syncTheme(theme, typography, ready, hasApplied, doc?)` and `runThemeEffect(theme, typography, ready, hasApplied, getIsDark, setIsDark, doc?)`: `typography` is the new second parameter. The style element holds `buildThemeCss(resolved) + buildTypographyCss(typography)`.
- `readXtermFont(el: Element): string` in `xtermTheme.ts`.
- `SafeConfig['appearance']` becomes `{ themeId: string; typography: Typography }`. `useSettingsHandlers` returns `handleTypographyChange(typography: Typography): void`.

- [ ] **Step 1: Write the failing tests**

`test/shared/theme/typography.test.ts`:

```ts
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import {
  buildTypographyCss,
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_TYPOGRAPHY,
  DEFAULT_UI_FONT_STACK,
  fontStack,
  isSafeFontFamily,
  sanitizeTypography,
} from '../../../src/shared/theme/typography';

const squash = (s: string): string => s.replace(/\s+/g, '');

describe('isSafeFontFamily', () => {
  it('accepts font-family lists', () => {
    expect(isSafeFontFamily('Inter')).toBe(true);
    expect(isSafeFontFamily("'JetBrains Mono', monospace")).toBe(true);
  });

  it('rejects empty, long, non-string and unsafe values', () => {
    for (const bad of [
      '',
      '   ',
      'x'.repeat(201),
      42,
      null,
      'Inter; color: red',
      'Inter } body {',
      'url(https://example.com/x.woff)',
      "'Unclosed",
      'a\u0000b',
    ]) {
      expect(isSafeFontFamily(bad)).toBe(false);
    }
  });
});

describe('sanitizeTypography', () => {
  it('keeps safe values and drops the rest', () => {
    expect(sanitizeTypography({ uiFont: 'Inter', codeFont: 'url(x)' })).toEqual({
      uiFont: 'Inter',
      codeFont: null,
    });
    expect(sanitizeTypography(undefined)).toEqual(DEFAULT_TYPOGRAPHY);
    expect(sanitizeTypography('Inter')).toEqual(DEFAULT_TYPOGRAPHY);
  });
});

describe('buildTypographyCss', () => {
  it('puts the user font first and keeps the built-in stack as fallback', () => {
    expect(fontStack('Inter', DEFAULT_UI_FONT_STACK)).toBe(`Inter, ${DEFAULT_UI_FONT_STACK}`);
    expect(fontStack(null, DEFAULT_UI_FONT_STACK)).toBe(DEFAULT_UI_FONT_STACK);
    expect(buildTypographyCss({ uiFont: 'Inter', codeFont: null })).toBe(
      `:root:root {\n  --font-code: ${DEFAULT_CODE_FONT_STACK};\n  --font-ui: Inter, ${DEFAULT_UI_FONT_STACK};\n}\n`
    );
  });

  it('never emits an unsafe value', () => {
    const css = buildTypographyCss({ uiFont: 'x} body {', codeFont: null } as never);
    expect(css).not.toContain('body {');
  });
});

describe('default stacks match the CSS and Tailwind fallbacks', () => {
  const root = path.resolve(__dirname, '../../..');

  it('index.css body uses var(--font-ui, <ui stack>)', () => {
    const css = fs.readFileSync(path.join(root, 'src/renderer/index.css'), 'utf8');
    expect(squash(css)).toContain(squash(`font-family: var(--font-ui, ${DEFAULT_UI_FONT_STACK})`));
  });

  it('tailwind sans and mono use the variables with the same stacks', () => {
    const require = createRequire(import.meta.url);
    const config = require(path.join(root, 'tailwind.config.js')) as {
      theme: { extend: { fontFamily: { sans: string[]; mono: string[] } } };
    };
    const { sans, mono } = config.theme.extend.fontFamily;
    expect(squash(sans.join(','))).toBe(squash(`var(--font-ui, ${DEFAULT_UI_FONT_STACK})`));
    expect(squash(mono.join(','))).toBe(squash(`var(--font-code, ${DEFAULT_CODE_FONT_STACK})`));
  });
});
```

In `test/main/ipc/configValidation.test.ts`, next to the appearance tests:

```ts
  it('accepts appearance.typography with both keys', () => {
    const typography = { uiFont: 'Inter', codeFont: null };
    expect(validateConfigUpdatePayload('appearance', { typography })).toEqual({
      valid: true,
      section: 'appearance',
      data: { typography },
    });
  });

  it('rejects bad typography', () => {
    const bad: unknown[] = [
      null,
      'Inter',
      { uiFont: 'Inter' },
      { uiFont: 'Inter', codeFont: null, extra: 1 },
      { uiFont: '', codeFont: null },
      { uiFont: 'url(x)', codeFont: null },
      { uiFont: 'x'.repeat(201), codeFont: null },
      { uiFont: 3, codeFont: null },
    ];
    for (const typography of bad) {
      expect(validateConfigUpdatePayload('appearance', { typography }).valid).toBe(false);
    }
  });
```

`test/main/services/infrastructure/ConfigManager.typography.test.ts`:

```ts
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConfigManager } from '../../../../src/main/services/infrastructure/ConfigManager';

describe('ConfigManager typography', () => {
  let dir: string;
  let configPath: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-typo-'));
    configPath = path.join(dir, 'config.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function load(): Promise<ConfigManager> {
    const manager = new ConfigManager(configPath);
    await manager.initialize();
    return manager;
  }

  it('defaults to the built-in stacks', async () => {
    const manager = await load();
    expect(manager.getConfig().appearance).toEqual({
      themeId: 'default-dark',
      typography: { uiFont: null, codeFont: null },
    });
  });

  it('fills typography for a config saved before it existed and drops unsafe values', async () => {
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        appearance: { themeId: 'dracula-classic', typography: { uiFont: 'Inter', codeFont: 'url(x)' } },
      })
    );
    const manager = await load();
    expect(manager.getConfig().appearance).toEqual({
      themeId: 'dracula-classic',
      typography: { uiFont: 'Inter', codeFont: null },
    });
  });

  it('keeps typography when only the theme changes', async () => {
    const manager = await load();
    manager.updateConfig('appearance', { typography: { uiFont: 'Inter', codeFont: 'Fira Code' } });
    manager.updateConfig('appearance', { themeId: 'light-2026' });
    expect(manager.getConfig().appearance.typography).toEqual({
      uiFont: 'Inter',
      codeFont: 'Fira Code',
    });
  });
});
```

In `test/renderer/hooks/useTheme.test.ts`:
- Import `buildTypographyCss` and `DEFAULT_TYPOGRAPHY` from `../../../src/shared/theme/typography`.
- Pass `DEFAULT_TYPOGRAPHY` as the new second argument in every `syncTheme(...)` and `runThemeEffect(...)` call.
- Where a test compares the style text or cached CSS with `css(id)`, compare with `css(id) + buildTypographyCss(DEFAULT_TYPOGRAPHY)` instead.
- Add:

```ts
  it('writes the fonts with the theme and treats a font change as a change', () => {
    syncTheme(findTheme('default-dark'), DEFAULT_TYPOGRAPHY, true, false);
    const r = syncTheme(
      findTheme('default-dark'),
      { uiFont: 'Inter', codeFont: null },
      true,
      true
    );
    expect(r.transitioning).toBe(true);
    expect(document.getElementById(THEME_STYLE_ID)?.textContent).toContain('--font-ui: Inter, ');
  });
```

In `test/renderer/components/terminal/xtermTheme.test.ts`:

```ts
import { DEFAULT_CODE_FONT_STACK } from '../../../../src/shared/theme/typography';
```

```ts
describe('readXtermFont', () => {
  it('reads --font-code from the element, else the default stack', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    expect(readXtermFont(el)).toBe(DEFAULT_CODE_FONT_STACK);
    el.style.setProperty('--font-code', "'Fira Code', monospace");
    expect(readXtermFont(el)).toBe("'Fira Code', monospace");
    el.remove();
  });
});
```

(Add `readXtermFont` to the existing import from `xtermTheme`.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/shared/theme/typography.test.ts test/main/ipc/configValidation.test.ts test/main/services/infrastructure/ConfigManager.typography.test.ts test/renderer/hooks/useTheme.test.ts test/renderer/components/terminal/xtermTheme.test.ts`
Expected: FAIL. The new modules don't exist yet, typography is rejected as an unsupported key, and `readXtermFont` is missing.

- [ ] **Step 3: Implement**

`src/shared/theme/cssValue.ts`: move `hasControlChar`, `isBalanced` and the two value regexes out of `resolve.ts`:

```ts
/**
 * Guard for values interpolated verbatim into a <style> element: pinned variables and fonts.
 * The app has no CSP, so a shared theme could otherwise load a remote URL as a tracking beacon.
 */

const FORBIDDEN_RE = /[{};<>\\@]|\/\*/;
const RESOURCE_FN_RE = /(?:url|image|image-set|cross-fade|element|src)\s*\(/i;

/** True when the value holds an ASCII control character (U+0000-U+001F or U+007F). */
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** True when every quote closes and every paren closes in order. Parens inside quotes are ignored. */
function isBalanced(value: string): boolean {
  let quote: string | null = null;
  let depth = 0;
  for (const ch of value) {
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return quote === null && depth === 0;
}

/**
 * Non-empty after trim, at most `max` characters, none of `{ } ; < > \ @` or `/*`,
 * no control characters, no resource-loading functions (`url(`, `image(`, `image-set(`,
 * `-webkit-image-set(`, `cross-fade(`, `element(`, `src(`), balanced quotes and parens.
 */
export function isSafeCssValue(value: string, max: number): boolean {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !FORBIDDEN_RE.test(value) &&
    !hasControlChar(value) &&
    !RESOURCE_FN_RE.test(value) &&
    isBalanced(value)
  );
}
```

`src/shared/theme/resolve.ts`: delete the moved helpers and regexes, import `isSafeCssValue`, keep `PIN_NAME_RE` and `PIN_VALUE_MAX = 200`, and keep `isSafePin`'s doc comment:

```ts
export function isSafePin(name: string, value: string): boolean {
  return PIN_NAME_RE.test(name) && isSafeCssValue(value, PIN_VALUE_MAX);
}
```

`src/shared/theme/typography.ts`:

```ts
/**
 * Global fonts. Stored in config (appearance.typography), not in themes, so they
 * survive theme switches. Emitted as --font-ui and --font-code next to the theme CSS.
 */

import { isSafeCssValue } from './cssValue';

export interface Typography {
  /** CSS font-family list for the interface. null = built-in stack. */
  uiFont: string | null;
  /** CSS font-family list for code. null = built-in stack. */
  codeFont: string | null;
}

export const DEFAULT_TYPOGRAPHY: Typography = { uiFont: null, codeFont: null };

export const FONT_VALUE_MAX = 200;

/** The body stack index.css used before typography settings */
export const DEFAULT_UI_FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif";

/** Tailwind's default mono stack, which font-mono used before typography settings */
export const DEFAULT_CODE_FONT_STACK =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace";

export const UI_FONT_SUGGESTIONS: readonly string[] = [
  'system-ui',
  'Inter',
  'SF Pro Text',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'IBM Plex Sans',
];

export const CODE_FONT_SUGGESTIONS: readonly string[] = [
  'JetBrains Mono',
  'Fira Code',
  'SF Mono',
  'Menlo',
  'Cascadia Code',
  'Consolas',
  'IBM Plex Mono',
];

export function isSafeFontFamily(value: unknown): value is string {
  return typeof value === 'string' && isSafeCssValue(value, FONT_VALUE_MAX);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Typography from untrusted input (config file, store). Unsafe or missing values become null. */
export function sanitizeTypography(raw: unknown): Typography {
  if (!isPlainObject(raw)) return { ...DEFAULT_TYPOGRAPHY };
  return {
    uiFont: isSafeFontFamily(raw.uiFont) ? raw.uiFont.trim() : null,
    codeFont: isSafeFontFamily(raw.codeFont) ? raw.codeFont.trim() : null,
  };
}

/** The user's font first, the built-in stack after it as a fallback */
export function fontStack(font: string | null, fallback: string): string {
  return font ? `${font}, ${fallback}` : fallback;
}

export function buildTypographyCss(typography: Typography): string {
  const safe = sanitizeTypography(typography);
  return (
    ':root:root {\n' +
    `  --font-code: ${fontStack(safe.codeFont, DEFAULT_CODE_FONT_STACK)};\n` +
    `  --font-ui: ${fontStack(safe.uiFont, DEFAULT_UI_FONT_STACK)};\n` +
    '}\n'
  );
}
```

`src/main/services/infrastructure/ConfigManager.ts`:

```ts
import { DEFAULT_TYPOGRAPHY, sanitizeTypography, type Typography } from '@shared/theme/typography';
```

```ts
export interface AppearanceConfig {
  /** Id of the active theme (built-in or custom) */
  themeId: string;
  /** Global UI and code fonts */
  typography: Typography;
}
```

Default: `appearance: { themeId: 'default-dark', typography: { ...DEFAULT_TYPOGRAPHY } },`

In `mergeWithDefaults`:

```ts
      appearance: {
        ...DEFAULT_CONFIG.appearance,
        ...(loaded.appearance ?? {}),
        typography: sanitizeTypography(loaded.appearance?.typography),
      },
```

`updateConfig` already replaces `appearance.typography` as a whole, because the validator requires the full object. No change there.

`src/main/ipc/configValidation.ts`:

```ts
import { isSafeFontFamily, type Typography } from '@shared/theme/typography';
```

```ts
const TYPOGRAPHY_KEYS = ['uiFont', 'codeFont'] as const;

function validateTypography(value: unknown): { typography: Typography } | { error: string } {
  if (!isPlainObject(value)) return { error: 'appearance.typography must be an object' };
  for (const key of Object.keys(value)) {
    if (!(TYPOGRAPHY_KEYS as readonly string[]).includes(key)) {
      return { error: `Unsupported appearance.typography key: ${key}` };
    }
  }
  const typography: Typography = { uiFont: null, codeFont: null };
  for (const key of TYPOGRAPHY_KEYS) {
    if (!(key in value)) return { error: `appearance.typography.${key} is required` };
    const font = value[key];
    if (font !== null && !isSafeFontFamily(font)) {
      return {
        error: `appearance.typography.${key} must be null or a font-family list of at most 200 characters`,
      };
    }
    typography[key] = font === null ? null : font.trim();
  }
  return { typography };
}
```

In `validateAppearanceSection`'s switch:

```ts
      case 'typography': {
        const checked = validateTypography(value);
        if ('error' in checked) return { valid: false, error: checked.error };
        result.typography = checked.typography;
        break;
      }
```

`src/shared/types/notifications.ts`, inside `appearance?`:

```ts
    /** Global UI and code fonts. Missing in configs saved before Plan 3. */
    typography?: Typography;
```

with `import type { Typography } from '../theme/typography';` at the top.

`src/renderer/index.css`, the `body` rule:

```css
body {
  font-family: var(
    --font-ui,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    'Roboto',
    'Oxygen',
    'Ubuntu',
    'Cantarell',
    'Fira Sans',
    'Droid Sans',
    'Helvetica Neue',
    sans-serif
  );
```

(Keep the rest of the rule. Prettier may wrap it differently, and the test ignores whitespace.)

`tailwind.config.js`, inside `theme.extend`, next to `colors`:

```js
      // Global fonts from Settings → Appearance (appearance.typography). The fallbacks
      // equal DEFAULT_UI_FONT_STACK and DEFAULT_CODE_FONT_STACK in src/shared/theme/typography.ts.
      fontFamily: {
        sans: [
          "var(--font-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', sans-serif)",
        ],
        mono: [
          "var(--font-code, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace)",
        ],
      },
```

`src/renderer/hooks/useTheme.ts`:

```ts
import { buildTypographyCss, sanitizeTypography, type Typography } from '@shared/theme/typography';
```

```ts
export function syncTheme(
  theme: ThemeFile,
  typography: Typography,
  ready: boolean,
  hasApplied: boolean,
  doc: Document = document
): { applied: boolean; transitioning: boolean; isDark: boolean } {
  const resolved = resolveTheme(theme);
  if (!ready) return { applied: false, transitioning: false, isDark: resolved.isDarkBackground };
  const css = buildThemeCss(resolved) + buildTypographyCss(typography);
  // …rest unchanged
}
```

Give `runThemeEffect` the same new second parameter and pass it to `syncTheme`. In `useApplyTheme`:

```ts
  const rawTypography = useStore((s) => s.appConfig?.appearance?.typography);
  const typography = useMemo(() => sanitizeTypography(rawTypography), [rawTypography]);
```

Pass `typography` to `runThemeEffect`, and add it to the effect's dependency list.

`src/renderer/components/terminal/xtermTheme.ts`:

```ts
import { DEFAULT_CODE_FONT_STACK } from '@shared/theme/typography';
```

```ts
/** The code font from the element's --font-code (Settings → Appearance), else the default stack */
export function readXtermFont(el: Element): string {
  return getComputedStyle(el).getPropertyValue('--font-code').trim() || DEFAULT_CODE_FONT_STACK;
}
```

`src/renderer/components/terminal/TerminalView.tsx`: import `readXtermFont` with `readXtermTheme`. Use `fontFamily: readXtermFont(container),` in `new Terminal({...})`. In the theme observer:

```ts
    // Follow theme and font changes (useApplyTheme bumps data-theme-rev on <html>)
    const themeObserver = new MutationObserver(() => {
      term.options.theme = readXtermTheme(container);
      term.options.fontFamily = readXtermFont(container);
      if (container.clientWidth > 0) fit.fit();
    });
```

`src/renderer/components/chat/UserChatGroup.tsx`: replace the inline `fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'` with `fontFamily: 'var(--font-code)'`.

`src/renderer/utils/pluginUiStyle.ts`: in both places, `'var(--font-mono, ui-monospace, monospace)'` becomes `'var(--font-code, ui-monospace, monospace)'`.

`useSettingsConfig.ts`: `appearance: { themeId: string; typography: Typography };` in `SafeConfig`, and in `safeConfig`:

```ts
      appearance: {
        themeId: normalizeThemeId(displayConfig?.appearance?.themeId),
        typography: sanitizeTypography(displayConfig?.appearance?.typography),
      },
```

`useSettingsHandlers.ts`, next to `handleThemeChange` (add it to the returned object and its type):

```ts
  const handleTypographyChange = useCallback(
    (typography: Typography) => {
      void updateConfig('appearance', { typography });
    },
    [updateConfig]
  );
```

Its reset-to-defaults branch writes `appearance: { themeId: DEFAULT_THEME_ID }`. Change it to `appearance: { themeId: DEFAULT_THEME_ID, typography: { ...DEFAULT_TYPOGRAPHY } }`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/shared/theme/ test/main/ipc/configValidation.test.ts test/main/services/infrastructure/ test/renderer/hooks/useTheme.test.ts test/renderer/components/ test/renderer/utils/`
Expected: all PASS.

- [ ] **Step 5: Full suite, lint, typecheck, commit**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: all tests pass, 0 lint errors.

```bash
git add src/shared/theme/cssValue.ts src/shared/theme/resolve.ts src/shared/theme/typography.ts src/main/services/infrastructure/ConfigManager.ts src/main/ipc/configValidation.ts src/shared/types/notifications.ts src/renderer/index.css tailwind.config.js src/renderer/hooks/useTheme.ts src/renderer/components/terminal/ src/renderer/components/chat/UserChatGroup.tsx src/renderer/utils/pluginUiStyle.ts src/renderer/components/settings/hooks/ test/
git commit -m "feat(theme): global UI and code fonts in config and theme CSS"
```

---

### Task 5: Theme slice: live draft, autosave, revert and theme actions

**Files:**
- Modify: `src/renderer/store/slices/themeSlice.ts`
- Modify: `src/renderer/hooks/useTheme.ts` (the draft wins over the saved file)
- Test: `test/renderer/store/themeSlice.test.ts`
- Test: `test/renderer/hooks/useTheme.test.ts`

**Interfaces:**
- Consumes: `api.themes.save/rename/duplicate/delete/exportToFile/importFromText/reveal` (Task 2 adds `reveal`); `isBuiltinThemeId`, `findTheme` from `@shared/theme/builtins`.
- Produces, on `ThemeSlice`:
  - `THEME_AUTOSAVE_MS = 500` (exported const)
  - `type ThemeSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'`
  - `type ThemeActionResult<T> = { ok: true; data: T } | { ok: false; error: string }`
  - State: `themeDraft: ThemeFile | null`, `themeSaveStatus: ThemeSaveStatus`, `themeSaveError: string | null`, `themeRevertSnapshots: Record<string, ThemeFile>`
  - `updateThemeDraft(theme: ThemeFile): void`: live edit. Ignored for built-in ids and in browser mode. Keeps the first version of each theme for Revert. Schedules a save after `THEME_AUTOSAVE_MS`.
  - `flushThemeSave(): Promise<void>`: saves a pending draft now
  - `revertThemeEdits(id: string): Promise<void>`
  - `endThemeEditing(): Promise<void>`: flush, then clear the draft, snapshots and status
  - `duplicateTheme(id: string, name: string, mode: ThemeDuplicateMode): Promise<ThemeActionResult<ThemeFile>>`
  - `renameTheme(id: string, name: string): Promise<ThemeActionResult<ThemeFile>>`
  - `deleteTheme(id: string): Promise<ThemeActionResult<null>>`
  - `exportTheme(id: string): Promise<ThemeActionResult<string | null>>`
  - `importThemeFromText(text: string): Promise<ThemeImportResult | null>`
  - `revealThemeFile(stem: string): Promise<ThemeActionResult<null>>`
  - `fetchThemes()` ignores a response when a newer fetch started after it.
- `activeThemeFile(themeId: string, draft: ThemeFile | null, custom: readonly ThemeFile[]): ThemeFile`, exported from `useTheme.ts`. It returns the draft when `draft.id === themeId`, else `findTheme(themeId, custom)`. `useApplyTheme` uses it.

- [ ] **Step 1: Write the failing tests**

Add to `test/renderer/store/themeSlice.test.ts` (it already has `store`, `mockAPI`, `mine` and `LIST`):

```ts
describe('themeSlice editing', () => {
  let store: TestStore;
  let mockAPI: MockElectronAPI;

  beforeEach(() => {
    vi.useFakeTimers();
    mockAPI = installMockElectronAPI();
    mockAPI.themes.list.mockResolvedValue(LIST);
    mockAPI.themes.get.mockImplementation((id: string) =>
      Promise.resolve(id === 'mine' ? mine : null)
    );
    mockAPI.themes.save.mockImplementation((t: ThemeFile) => Promise.resolve(t));
    store = createTestStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ignores a fetch response that a newer fetch overtook', async () => {
    let resolveFirst: (v: ThemeListEntry[]) => void = () => undefined;
    mockAPI.themes.list
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(LIST);
    const first = store.getState().fetchThemes();
    await store.getState().fetchThemes();
    resolveFirst([LIST[0]]);
    await first;
    expect(store.getState().themeList).toEqual(LIST);
  });

  it('autosaves the draft after 500 ms and keeps the original for Revert', async () => {
    await store.getState().fetchThemes();
    const edited = { ...mine, palette: { ...mine.palette, red: '#ff0000' } };
    store.getState().updateThemeDraft(edited);
    expect(store.getState().themeDraft).toEqual(edited);
    expect(store.getState().themeSaveStatus).toBe('pending');
    expect(store.getState().themeRevertSnapshots.mine).toEqual(mine);

    await vi.advanceTimersByTimeAsync(499);
    expect(mockAPI.themes.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.save).toHaveBeenCalledWith(edited);
    expect(store.getState().themeSaveStatus).toBe('saved');
    expect(store.getState().customThemes).toContainEqual(edited);
  });

  it('saves once for a burst of edits', async () => {
    await store.getState().fetchThemes();
    for (const red of ['#110000', '#220000', '#330000']) {
      store.getState().updateThemeDraft({ ...mine, palette: { ...mine.palette, red } });
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.save.mock.calls[0][0].palette.red).toBe('#330000');
  });

  it('never drafts a built-in theme', () => {
    store.getState().updateThemeDraft({ ...mine, id: 'default-dark' });
    expect(store.getState().themeDraft).toBeNull();
  });

  it('reverts to the theme as it was before the first edit', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'Changed' });
    store.getState().updateThemeDraft({ ...mine, name: 'Changed again' });
    await store.getState().revertThemeEdits('mine');
    expect(store.getState().themeDraft).toEqual(mine);
    expect(mockAPI.themes.save).toHaveBeenLastCalledWith(mine);
  });

  it('reports a failed save and keeps the draft', async () => {
    await store.getState().fetchThemes();
    mockAPI.themes.save.mockRejectedValueOnce(new Error('disk full'));
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().flushThemeSave();
    expect(store.getState().themeSaveStatus).toBe('error');
    expect(store.getState().themeSaveError).toBe('disk full');
    expect(store.getState().themeDraft?.name).toBe('X');
  });

  it('flushes and clears everything when editing ends', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().endThemeEditing();
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(store.getState().themeDraft).toBeNull();
    expect(store.getState().themeRevertSnapshots).toEqual({});
    expect(store.getState().themeSaveStatus).toBe('idle');
  });

  it('saves a pending draft before renaming, then renames the draft too', async () => {
    await store.getState().fetchThemes();
    mockAPI.themes.rename.mockResolvedValue({ ...mine, name: 'New' });
    store.getState().updateThemeDraft({ ...mine, palette: { ...mine.palette, red: '#ff0000' } });
    const result = await store.getState().renameTheme('mine', 'New');
    expect(result.ok).toBe(true);
    expect(mockAPI.themes.save.mock.invocationCallOrder[0]).toBeLessThan(
      mockAPI.themes.rename.mock.invocationCallOrder[0]
    );
    expect(store.getState().themeDraft?.name).toBe('New');
    expect(store.getState().themeDraft?.palette.red).toBe('#ff0000');
  });

  it('turns action errors into results', async () => {
    mockAPI.themes.delete.mockRejectedValueOnce(new Error('Theme not found'));
    expect(await store.getState().deleteTheme('gone')).toEqual({
      ok: false,
      error: 'Theme not found',
    });
    mockAPI.themes.duplicate.mockResolvedValueOnce({ ...mine, id: 'mine-copy' });
    expect(await store.getState().duplicateTheme('mine', 'Mine copy', 'follow-palette')).toEqual({
      ok: true,
      data: { ...mine, id: 'mine-copy' },
    });
  });

  it('drops the draft and snapshot of a deleted theme', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().deleteTheme('mine');
    expect(store.getState().themeDraft).toBeNull();
    expect(store.getState().themeRevertSnapshots).toEqual({});
  });
});
```

Add to `test/renderer/hooks/useTheme.test.ts`:

```ts
describe('activeThemeFile', () => {
  it('prefers the draft of the active theme', () => {
    const draft = { ...custom, name: 'Draft' };
    expect(activeThemeFile('mine', draft, [custom])).toBe(draft);
    expect(activeThemeFile('mine', null, [custom])).toBe(custom);
    expect(activeThemeFile('default-light', draft, [custom]).id).toBe('default-light');
  });
});
```

(Add `activeThemeFile` to the import from `useTheme`.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/renderer/store/themeSlice.test.ts test/renderer/hooks/useTheme.test.ts`
Expected: FAIL. `updateThemeDraft is not a function`, `activeThemeFile` is missing, and the old fetch response wins.

- [ ] **Step 3: Implement**

`src/renderer/hooks/useTheme.ts`:

```ts
/** The theme to paint: the live draft when it belongs to the active theme, else the saved file */
export function activeThemeFile(
  themeId: string,
  draft: ThemeFile | null,
  custom: readonly ThemeFile[]
): ThemeFile {
  return draft && draft.id === themeId ? draft : findTheme(themeId, custom);
}
```

In `useApplyTheme`, select `themeDraft: s.themeDraft` in the `useShallow` block, and:

```ts
  const theme = useMemo(
    () => activeThemeFile(themeId, themeDraft, customThemes),
    [themeId, themeDraft, customThemes]
  );
```

`src/renderer/store/slices/themeSlice.ts`: rewrite the slice as below. Keep the existing header comment, and add a paragraph about the draft.

```ts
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
  // …existing fields and actions, unchanged…

  /** Live edits of a custom theme. useApplyTheme paints it when it is the active theme. */
  themeDraft: ThemeFile | null;
  themeSaveStatus: ThemeSaveStatus;
  themeSaveError: string | null;
  /** Each edited theme as it was before its first edit in this Settings visit, for Revert */
  themeRevertSnapshots: Record<string, ThemeFile>;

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

  const clearSaveTimer = (): void => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  };

  /** Writes one draft. Status changes only while that draft is still the current one. */
  const saveDraft = async (draft: ThemeFile): Promise<void> => {
    const themes = api.themes;
    if (!themes) return;
    if (get().themeDraft === draft) set({ themeSaveStatus: 'saving', themeSaveError: null });
    try {
      const saved = await themes.save(draft);
      set((s) => ({
        customThemes: [...s.customThemes.filter((t) => t.id !== saved.id), saved],
        ...(s.themeDraft === draft ? { themeSaveStatus: 'saved' as const } : {}),
      }));
    } catch (error) {
      logger.error('Failed to save theme:', error);
      if (get().themeDraft === draft) {
        set({ themeSaveStatus: 'error', themeSaveError: getErrorMessage(error) });
      }
    }
  };

  /** Drops a theme's draft and snapshot, for example after it was deleted */
  const forget = (id: string): void => {
    set((s) => {
      const { [id]: _gone, ...snapshots } = s.themeRevertSnapshots;
      const isDraft = s.themeDraft?.id === id;
      if (isDraft) clearSaveTimer();
      return {
        themeRevertSnapshots: snapshots,
        ...(isDraft ? { themeDraft: null, themeSaveStatus: 'idle' as const, themeSaveError: null } : {}),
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
        set({ themeList: builtinEntries(), customThemes: [], themesLoaded: true, themesError: null });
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
      if (!themeDraft || themeSaveStatus !== 'pending') return;
      await saveDraft(themeDraft);
    },

    revertThemeEdits: async (id) => {
      const snapshot = get().themeRevertSnapshots[id];
      if (!snapshot) return;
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
      if (result.ok) void get().fetchThemes();
      return result;
    },

    renameTheme: async (id, name) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      await get().flushThemeSave();
      const result = await attempt(() => themes.rename(id, name));
      if (result.ok) {
        set((s) => ({
          themeDraft:
            s.themeDraft?.id === id ? { ...s.themeDraft, name: result.data.name } : s.themeDraft,
          customThemes: s.customThemes.map((t) =>
            t.id === id ? { ...t, name: result.data.name } : t
          ),
        }));
        void get().fetchThemes();
      }
      return result;
    },

    deleteTheme: async (id) => {
      const themes = api.themes;
      if (!themes) return NO_THEMES_API;
      const result = await attempt(async () => {
        await themes.delete(id);
        return null;
      });
      if (result.ok) {
        forget(id);
        void get().fetchThemes();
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
```

Keep `builtinEntries` and `initialIsDark` as they are. The `delete` test only needs `forget` to run on success. The mock's `delete` resolves by default.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/store/themeSlice.test.ts test/renderer/hooks/useTheme.test.ts`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/renderer/store/slices/themeSlice.ts src/renderer/hooks/useTheme.ts test/renderer/store/themeSlice.test.ts test/renderer/hooks/useTheme.test.ts
git commit -m "feat(theme): live theme drafts with autosave, revert and theme actions"
```

---
### Task 6: Appearance tab and theme picker

The new tab with the theme list. The Theme row leaves General.

**Files:**
- Create: `src/renderer/components/settings/appearance/AppearanceSection.tsx`
- Create: `src/renderer/components/settings/appearance/ThemePicker.tsx`
- Modify: `src/renderer/components/settings/sections/index.ts`
- Modify: `src/renderer/components/settings/SettingsTabs.tsx`
- Modify: `src/renderer/components/settings/SettingsView.tsx`
- Modify: `src/renderer/components/settings/sections/GeneralSection.tsx`
- Create: `test/renderer/components/settings/appearance/render.ts`
- Test: `test/renderer/components/settings/appearance/ThemePicker.test.ts` (new)

**Interfaces:**
- Consumes: `activeThemeFile` (Task 5, `@renderer/hooks/useTheme`); `endThemeEditing` (Task 5); `buildThemeOptions`, `missingThemeNote` (`@renderer/utils/themeOptions`); `SafeConfig` with `appearance.typography` and `handleTypographyChange` (Task 4).
- Produces:
  - `SettingsSection` gains `'appearance'`. The tab order is General, Appearance, Connection, Workspaces, Notifications, Advanced. Its icon is lucide `Palette`.
  - `AppearanceSection` props: `{ safeConfig: SafeConfig; saving: boolean; onThemeChange: (themeId: string) => void; onTypographyChange: (typography: Typography) => void }`. It is exported from `sections/index.ts`. Later tasks add parts to it.
  - `ThemePicker` props: `{ entries: readonly ThemeListEntry[]; activeId: string; disabled?: boolean; onSelect: (id: string) => void }`. Each row is a `button` with `role="option"`, `aria-selected`, and `data-testid="theme-row-<id>"`.
  - The test helpers in `render.ts`: `render`, `click`, `typeInto`, `pressKey`, `blurElement`, `selectValue`, `byTestId`, `allByTestId`. Tests are `.test.ts` files (vitest only picks up `test/**/*.test.ts`), so they build elements with `React.createElement`.

- [ ] **Step 1: Write the test helpers and the failing test**

`test/renderer/components/settings/appearance/render.ts`:

```ts
/**
 * Small React render helpers for component tests (no testing-library in this repo).
 */

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Rendered {
  container: HTMLDivElement;
  rerender: (element: React.ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
}

export async function render(element: React.ReactElement): Promise<Rendered> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    rerender: async (next) => {
      await act(async () => {
        root.render(next);
      });
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function need<T extends Element>(el: T | null): T {
  if (!el) throw new Error('element not found');
  return el;
}

export async function click(el: Element | null): Promise<void> {
  const target = need(el) as HTMLElement;
  await act(async () => {
    target.click();
  });
}

/** Sets an input or textarea value the way React notices, then fires `input` */
export async function typeInto(el: Element | null, value: string): Promise<void> {
  const target = need(el);
  const proto =
    target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export async function selectValue(el: Element | null, value: string): Promise<void> {
  const target = need(el);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

export async function pressKey(el: Element | null, key: string): Promise<void> {
  const target = need(el);
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

/** React's onBlur listens to focusout */
export async function blurElement(el: Element | null): Promise<void> {
  const target = need(el);
  await act(async () => {
    target.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}

export const byTestId = (root: ParentNode, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

export const allByTestId = (root: ParentNode, prefix: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`),
];
```

`test/renderer/components/settings/appearance/ThemePicker.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemePicker } from '../../../../../src/renderer/components/settings/appearance/ThemePicker';

import { allByTestId, byTestId, click, render, type Rendered } from './render';

import type { ThemeListEntry } from '../../../../../src/shared/theme/types';

const ENTRIES: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416', '#fafafa'] },
  { id: 'mine', name: 'Mine', builtIn: false, swatches: ['#101010', '#f0f0f0'] },
  { id: 'mine-2', name: 'Mine', builtIn: false, swatches: ['#202020', '#e0e0e0'] },
];

describe('ThemePicker', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('lists every theme with a swatch strip and marks the active one', async () => {
    view = await render(
      React.createElement(ThemePicker, { entries: ENTRIES, activeId: 'mine', onSelect: vi.fn() })
    );
    const rows = allByTestId(view.container, 'theme-row-');
    expect(rows.map((r) => r.dataset.testid)).toEqual([
      'theme-row-default-dark',
      'theme-row-mine',
      'theme-row-mine-2',
    ]);
    expect(byTestId(view.container, 'theme-row-mine')!.getAttribute('aria-selected')).toBe('true');
    expect(byTestId(view.container, 'theme-row-default-dark')!.getAttribute('aria-selected')).toBe(
      'false'
    );
    expect(byTestId(view.container, 'theme-row-mine')!.querySelectorAll('[data-swatch]')).toHaveLength(2);
    expect(byTestId(view.container, 'theme-row-default-dark')!.textContent).toContain('Built-in');
    // Duplicate names show their id
    expect(byTestId(view.container, 'theme-row-mine-2')!.textContent).toContain('Mine (mine-2)');
  });

  it('activates a theme on click', async () => {
    const onSelect = vi.fn();
    view = await render(
      React.createElement(ThemePicker, { entries: ENTRIES, activeId: 'mine', onSelect })
    );
    await click(byTestId(view.container, 'theme-row-default-dark'));
    expect(onSelect).toHaveBeenCalledWith('default-dark');
  });

  it('does nothing while disabled', async () => {
    const onSelect = vi.fn();
    view = await render(
      React.createElement(ThemePicker, {
        entries: ENTRIES,
        activeId: 'mine',
        disabled: true,
        onSelect,
      })
    );
    await click(byTestId(view.container, 'theme-row-default-dark'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run test/renderer/components/settings/appearance/ThemePicker.test.ts`
Expected: FAIL, because the `ThemePicker` module is missing.

- [ ] **Step 3: Implement**

`src/renderer/components/settings/appearance/ThemePicker.tsx`:

```tsx
/**
 * ThemePicker - every usable theme with a swatch strip. Clicking a row activates it.
 */

import { useMemo } from 'react';

import { buildThemeOptions } from '@renderer/utils/themeOptions';
import { Check } from 'lucide-react';

import type { ThemeListEntry } from '@shared/theme/types';

interface ThemePickerProps {
  readonly entries: readonly ThemeListEntry[];
  readonly activeId: string;
  readonly disabled?: boolean;
  readonly onSelect: (id: string) => void;
}

export const ThemePicker = ({
  entries,
  activeId,
  disabled = false,
  onSelect,
}: ThemePickerProps): React.JSX.Element => {
  const labels = useMemo(
    () => new Map(buildThemeOptions(entries).map((o) => [o.value, o.label])),
    [entries]
  );

  return (
    <div role="listbox" aria-label="Themes" className="flex flex-col gap-1 py-2">
      {entries.map((entry) => {
        const active = entry.id === activeId;
        return (
          <button
            key={entry.id}
            type="button"
            role="option"
            aria-selected={active}
            data-testid={`theme-row-${entry.id}`}
            disabled={disabled}
            onClick={() => onSelect(entry.id)}
            className="flex items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50"
            style={{
              borderColor: active ? 'var(--color-border-emphasis)' : 'var(--color-border-subtle)',
              backgroundColor: active ? 'var(--color-surface-raised)' : 'transparent',
              color: 'var(--color-text)',
            }}
          >
            <span className="flex shrink-0 overflow-hidden rounded-sm" aria-hidden="true">
              {entry.swatches.map((color, i) => (
                <span
                  key={`${i}-${color}`}
                  data-swatch
                  className="block size-4"
                  style={{ backgroundColor: color }}
                />
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate">{labels.get(entry.id) ?? entry.name}</span>
            {entry.builtIn && (
              <span className="shrink-0 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Built-in
              </span>
            )}
            <span className="flex size-4 shrink-0 items-center justify-center">
              {active && <Check className="size-4" aria-label="Active theme" />}
            </span>
          </button>
        );
      })}
    </div>
  );
};
```

`src/renderer/components/settings/appearance/AppearanceSection.tsx` (this task's version):

```tsx
/**
 * AppearanceSection - Settings → Appearance: themes, the theme editor and fonts.
 * The only store-connected part of the tab. The editor always edits the active theme.
 */

import { useEffect, useMemo } from 'react';

import { api } from '@renderer/api';
import { activeThemeFile } from '@renderer/hooks/useTheme';
import { useStore } from '@renderer/store';
import { missingThemeNote } from '@renderer/utils/themeOptions';
import { useShallow } from 'zustand/react/shallow';

import { SettingsSectionHeader } from '../components';

import { ThemePicker } from './ThemePicker';

import type { SafeConfig } from '../hooks/useSettingsConfig';
import type { Typography } from '@shared/theme/typography';

interface AppearanceSectionProps {
  readonly safeConfig: SafeConfig;
  readonly saving: boolean;
  readonly onThemeChange: (themeId: string) => void;
  readonly onTypographyChange: (typography: Typography) => void;
}

export const AppearanceSection = ({
  safeConfig,
  saving,
  onThemeChange,
}: AppearanceSectionProps): React.JSX.Element => {
  const { themeList, customThemes, themeDraft, themesLoaded, themesError } = useStore(
    useShallow((s) => ({
      themeList: s.themeList,
      customThemes: s.customThemes,
      themeDraft: s.themeDraft,
      themesLoaded: s.themesLoaded,
      themesError: s.themesError,
    }))
  );
  const themeId = safeConfig.appearance.themeId;
  const theme = useMemo(
    () => activeThemeFile(themeId, themeDraft, customThemes),
    [themeId, themeDraft, customThemes]
  );
  const usable = useMemo(() => themeList.filter((e) => e.swatches.length > 0), [themeList]);
  const missingNote = useMemo(() => missingThemeNote(themeId, themeList), [themeId, themeList]);
  const canEditFiles = api.themes !== undefined;

  // Save a pending edit and forget the draft when Settings closes
  useEffect(
    () => () => {
      void useStore.getState().endThemeEditing();
    },
    []
  );

  return (
    <div>
      <SettingsSectionHeader title="Theme" />
      <ThemePicker
        entries={usable}
        activeId={theme.id}
        disabled={saving}
        onSelect={onThemeChange}
      />
      {themesLoaded && !themesError && canEditFiles && missingNote && (
        <div className="break-words py-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
          {missingNote}
        </div>
      )}
    </div>
  );
};
```

(`onTypographyChange` is used in Task 10. Leave it out of the destructuring until then, or lint fails on an unused variable.)

`sections/index.ts`: add `export { AppearanceSection } from '../appearance/AppearanceSection';`, keeping alphabetical order.

`SettingsTabs.tsx`: import `Palette` from lucide-react, add `'appearance'` to `SettingsSection`, and add `{ id: 'appearance', label: 'Appearance', icon: Palette },` right after General.

`SettingsView.tsx`: import `AppearanceSection` from `./sections`. Stop passing `onThemeChange` to `GeneralSection`, and add:

```tsx
          {activeSection === 'appearance' && (
            <AppearanceSection
              safeConfig={safeConfig}
              saving={saving}
              onThemeChange={handlers.handleThemeChange}
              onTypographyChange={handlers.handleTypographyChange}
            />
          )}
```

`GeneralSection.tsx`: remove the Theme `SettingRow`, the import message block, the missing-theme note, the theme problems block, the `onThemeChange` prop, and the theme state and imports they used (`themeList`, `importThemeFromFile`, `themeOptions`, `themeProblems`, `themesLoaded`, `themesError`, `configuredThemeId`, `missingNote`, `importMessage`, `importingTheme`, `handleImportTheme`, and the `themeOptions` util imports). The "Open Claude responses by default" rows and the rest of the old Appearance group stay. Rename that group's `SettingsSectionHeader` from `Appearance` to `Display`, so General and the new tab don't share a label. Update the file's header comment.

Theme file problems and Import come back on the Appearance tab in Task 7.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/components/settings/ test/renderer/utils/themeOptions.test.ts`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/renderer/components/settings/ test/renderer/components/settings/appearance/
git commit -m "feat(theme): Appearance settings tab with a theme picker"
```

---

### Task 7: Theme actions: duplicate, rename, delete, export, import and file problems

**Files:**
- Create: `src/renderer/components/settings/appearance/ThemeActions.tsx`
- Create: `src/renderer/components/settings/appearance/DuplicateThemeForm.tsx`
- Create: `src/renderer/components/settings/appearance/PasteThemeForm.tsx`
- Create: `src/renderer/components/settings/appearance/ThemeProblems.tsx`
- Modify: `src/renderer/components/settings/appearance/AppearanceSection.tsx`
- Modify: `src/renderer/utils/themeOptions.ts`
- Test: `test/renderer/components/settings/appearance/ThemeActions.test.ts` (new)
- Test: `test/renderer/components/settings/appearance/ThemeProblems.test.ts` (new)
- Test: `test/renderer/utils/themeOptions.test.ts`

**Interfaces:**
- Consumes: slice actions from Task 5 (`duplicateTheme`, `renameTheme`, `deleteTheme`, `exportTheme`, `importThemeFromFile`, `importThemeFromText`, `revealThemeFile`); `defaultDuplicateName` (Task 3); `confirm` from `@renderer/components/common/ConfirmDialog`; `DEFAULT_THEME_ID`, `isBuiltinThemeId` from `@shared/theme/builtins`.
- Produces:
  - `themeOptions.ts`: `MAX_THEME_IMPORT_BYTES = 2 * 1024 * 1024`; `readDroppedThemeFile(file: Pick<File, 'size' | 'text'>): Promise<{ text: string } | { error: string }>`; `actionMessage<T>(result: ThemeActionResult<T>, successTitle: string, failTitle: string): ImportMessage`.
  - `ThemeActions` props: `{ theme: ThemeFile; builtIn: boolean; busy: boolean; onDuplicate: (name: string, mode: ThemeDuplicateMode) => void; onRename: (name: string) => void; onDelete: () => void; onExport: () => void; onImportFile: () => void; onImportText: (text: string) => void }`. Buttons have `data-testid` values `theme-duplicate`, `theme-rename`, `theme-delete`, `theme-export`, `theme-import-file` and `theme-import-paste`. Rename and Delete render only for custom themes.
  - `DuplicateThemeForm` props: `{ initialName: string; busy: boolean; onSubmit: (name: string, mode: ThemeDuplicateMode) => void; onCancel: () => void }`. It has a name input (`duplicate-name`), radios `duplicate-mode-follow-palette` (checked by default) and `duplicate-mode-exact`, and a `duplicate-submit` button.
  - `PasteThemeForm` props: `{ busy: boolean; onSubmit: (text: string) => void; onCancel: () => void }`. It has a textarea (`paste-text`) and a `paste-submit` button, which is disabled while the text is empty.
  - `ThemeProblems` props: `{ problems: readonly ThemeFileProblem[]; canReveal: boolean; onReveal: (id: string) => void }`. Each problem has a `Show file` button (`theme-problem-reveal-<id>`) when `canReveal`.

- [ ] **Step 1: Write the failing tests**

Add to `test/renderer/utils/themeOptions.test.ts` (add the new names to its import):

```ts
describe('readDroppedThemeFile', () => {
  it('reads small files and refuses big ones', async () => {
    expect(await readDroppedThemeFile({ size: 10, text: () => Promise.resolve('{}') })).toEqual({
      text: '{}',
    });
    expect(
      await readDroppedThemeFile({
        size: MAX_THEME_IMPORT_BYTES + 1,
        text: () => Promise.resolve(''),
      })
    ).toEqual({ error: 'File is larger than 2 MB' });
    expect(
      await readDroppedThemeFile({ size: 1, text: () => Promise.reject(new Error('gone')) })
    ).toEqual({ error: 'Could not read file: gone' });
  });
});

describe('actionMessage', () => {
  it('words successes and failures', () => {
    expect(actionMessage({ ok: true, data: null }, 'Deleted', 'Delete failed')).toEqual({
      kind: 'success',
      title: 'Deleted',
      details: [],
    });
    expect(actionMessage({ ok: false, error: 'nope' }, 'Deleted', 'Delete failed')).toEqual({
      kind: 'error',
      title: 'Delete failed',
      details: ['nope'],
    });
  });
});
```

`test/renderer/components/settings/appearance/ThemeActions.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeActions } from '../../../../../src/renderer/components/settings/appearance/ThemeActions';

import { byTestId, click, render, type Rendered, typeInto } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

function props(overrides: Partial<Parameters<typeof ThemeActions>[0]> = {}) {
  return {
    theme: mine,
    builtIn: false,
    busy: false,
    onDuplicate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
    onImportFile: vi.fn(),
    onImportText: vi.fn(),
    ...overrides,
  };
}

describe('ThemeActions', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('hides Rename and Delete for built-in themes', async () => {
    view = await render(React.createElement(ThemeActions, props({ builtIn: true })));
    expect(byTestId(view.container, 'theme-duplicate')).not.toBeNull();
    expect(byTestId(view.container, 'theme-export')).not.toBeNull();
    expect(byTestId(view.container, 'theme-rename')).toBeNull();
    expect(byTestId(view.container, 'theme-delete')).toBeNull();
  });

  it('duplicates with Follow palette by default', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-duplicate'));
    const name = byTestId(view.container, 'duplicate-name') as HTMLInputElement;
    expect(name.value).toBe('Mine copy');
    expect((byTestId(view.container, 'duplicate-mode-follow-palette') as HTMLInputElement).checked).toBe(
      true
    );
    expect(view.container.textContent).toContain('Follow palette');
    expect(view.container.textContent).toContain('Exact copy');
    await click(byTestId(view.container, 'duplicate-submit'));
    expect(p.onDuplicate).toHaveBeenCalledWith('Mine copy', 'follow-palette');
  });

  it('duplicates as an exact copy under a typed name', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-duplicate'));
    await typeInto(byTestId(view.container, 'duplicate-name'), '  Night  ');
    await click(byTestId(view.container, 'duplicate-mode-exact'));
    await click(byTestId(view.container, 'duplicate-submit'));
    expect(p.onDuplicate).toHaveBeenCalledWith('Night', 'exact');
  });

  it('renames through an inline field', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-rename'));
    await typeInto(byTestId(view.container, 'rename-name'), 'Renamed');
    await click(byTestId(view.container, 'rename-submit'));
    expect(p.onRename).toHaveBeenCalledWith('Renamed');
  });

  it('imports pasted JSON', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-import-paste'));
    const submit = byTestId(view.container, 'paste-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await typeInto(byTestId(view.container, 'paste-text'), '{"name":"X"}');
    await click(byTestId(view.container, 'paste-submit'));
    expect(p.onImportText).toHaveBeenCalledWith('{"name":"X"}');
  });

  it('passes the other buttons through', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-delete'));
    await click(byTestId(view.container, 'theme-export'));
    await click(byTestId(view.container, 'theme-import-file'));
    expect(p.onDelete).toHaveBeenCalled();
    expect(p.onExport).toHaveBeenCalled();
    expect(p.onImportFile).toHaveBeenCalled();
  });
});
```

`test/renderer/components/settings/appearance/ThemeProblems.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeProblems } from '../../../../../src/renderer/components/settings/appearance/ThemeProblems';

import { byTestId, click, render, type Rendered } from './render';

const problems = [{ id: 'Bad Name', name: 'Bad Name.json', errors: ['File name is not a valid theme id'] }];

describe('ThemeProblems', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('lists problems and reveals the file', async () => {
    const onReveal = vi.fn();
    view = await render(
      React.createElement(ThemeProblems, { problems, canReveal: true, onReveal })
    );
    expect(view.container.textContent).toContain('Bad Name.json');
    expect(view.container.textContent).toContain('File name is not a valid theme id');
    await click(byTestId(view.container, 'theme-problem-reveal-Bad Name'));
    expect(onReveal).toHaveBeenCalledWith('Bad Name');
  });

  it('renders nothing without problems', async () => {
    view = await render(
      React.createElement(ThemeProblems, { problems: [], canReveal: true, onReveal: vi.fn() })
    );
    expect(view.container.textContent).toBe('');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/renderer/utils/themeOptions.test.ts test/renderer/components/settings/appearance/`
Expected: the new tests FAIL, because the modules and exports are missing.

- [ ] **Step 3: Implement**

`src/renderer/utils/themeOptions.ts`: add

```ts
import { getErrorMessage } from '@shared/utils/errorHandling';

import type { ThemeActionResult } from '@renderer/store/slices/themeSlice';
```

```ts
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
```

`DuplicateThemeForm.tsx`:

```tsx
/**
 * DuplicateThemeForm - name and copy mode for Duplicate.
 * Follow palette drops locked colors so palette edits reach everything. Exact copy keeps them.
 */

import { useState } from 'react';

import type { ThemeDuplicateMode } from '@shared/theme/types';

interface DuplicateThemeFormProps {
  readonly initialName: string;
  readonly busy: boolean;
  readonly onSubmit: (name: string, mode: ThemeDuplicateMode) => void;
  readonly onCancel: () => void;
}

const MODES: readonly { mode: ThemeDuplicateMode; label: string; hint: string }[] = [
  {
    mode: 'follow-palette',
    label: 'Follow palette',
    hint: 'Palette edits change every color. It may not look identical at first.',
  },
  {
    mode: 'exact',
    label: 'Exact copy',
    hint: 'Looks identical. Locked colors ignore palette edits.',
  },
];

export const DuplicateThemeForm = ({
  initialName,
  busy,
  onSubmit,
  onCancel,
}: DuplicateThemeFormProps): React.JSX.Element => {
  const [name, setName] = useState(initialName);
  const [mode, setMode] = useState<ThemeDuplicateMode>('follow-palette');
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text)' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed) onSubmit(trimmed, mode);
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          Name
        </span>
        <input
          data-testid="duplicate-name"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          className="rounded-md border px-2 py-1"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        />
      </label>
      {MODES.map((m) => (
        <label key={m.mode} className="flex items-start gap-2">
          <input
            type="radio"
            name="duplicate-mode"
            data-testid={`duplicate-mode-${m.mode}`}
            checked={mode === m.mode}
            onChange={() => setMode(m.mode)}
            className="mt-1"
          />
          <span>
            <span className="font-medium">{m.label}</span>
            <span className="block text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {m.hint}
            </span>
          </span>
        </label>
      ))}
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="duplicate-submit"
          disabled={busy || !trimmed}
          className="rounded-md px-3 py-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' }}
        >
          Duplicate
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
};
```

`PasteThemeForm.tsx`:

```tsx
/**
 * PasteThemeForm - import a theme from pasted JSON (native or VS Code).
 */

import { useState } from 'react';

interface PasteThemeFormProps {
  readonly busy: boolean;
  readonly onSubmit: (text: string) => void;
  readonly onCancel: () => void;
}

export const PasteThemeForm = ({
  busy,
  onSubmit,
  onCancel,
}: PasteThemeFormProps): React.JSX.Element => {
  const [text, setText] = useState('');
  const empty = text.trim().length === 0;

  return (
    <form
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
      style={{ borderColor: 'var(--color-border)' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) onSubmit(text);
      }}
    >
      <textarea
        data-testid="paste-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        spellCheck={false}
        placeholder="Paste a theme file or a VS Code color theme"
        className="rounded-md border p-2 font-mono text-xs"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="paste-submit"
          disabled={busy || empty}
          className="rounded-md px-3 py-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' }}
        >
          Import
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
};
```

`ThemeActions.tsx`: a button row plus at most one open form (`'duplicate' | 'rename' | 'paste' | null`). Use the same button style as the forms' secondary buttons. Copy:

```tsx
/**
 * ThemeActions - actions on the active theme, plus importing new ones.
 */

import { useState } from 'react';

import { defaultDuplicateName } from '@shared/theme/edit';

import { DuplicateThemeForm } from './DuplicateThemeForm';
import { PasteThemeForm } from './PasteThemeForm';

import type { ThemeDuplicateMode, ThemeFile } from '@shared/theme/types';

interface ThemeActionsProps {
  readonly theme: ThemeFile;
  readonly builtIn: boolean;
  readonly busy: boolean;
  readonly onDuplicate: (name: string, mode: ThemeDuplicateMode) => void;
  readonly onRename: (name: string) => void;
  readonly onDelete: () => void;
  readonly onExport: () => void;
  readonly onImportFile: () => void;
  readonly onImportText: (text: string) => void;
}

type OpenForm = 'duplicate' | 'rename' | 'paste' | null;

const BUTTON_CLASS = 'rounded-md px-3 py-1.5 text-sm transition-colors disabled:opacity-50';
const BUTTON_STYLE = { backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' };

export const ThemeActions = ({
  theme,
  builtIn,
  busy,
  onDuplicate,
  onRename,
  onDelete,
  onExport,
  onImportFile,
  onImportText,
}: ThemeActionsProps): React.JSX.Element => {
  const [open, setOpen] = useState<OpenForm>(null);
  const [renameText, setRenameText] = useState(theme.name);
  const toggle = (form: OpenForm): void => {
    setRenameText(theme.name);
    setOpen((current) => (current === form ? null : form));
  };
  const close = (): void => setOpen(null);

  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="theme-duplicate" disabled={busy} onClick={() => toggle('duplicate')} className={BUTTON_CLASS} style={BUTTON_STYLE}>
          Duplicate
        </button>
        {!builtIn && (
          <button type="button" data-testid="theme-rename" disabled={busy} onClick={() => toggle('rename')} className={BUTTON_CLASS} style={BUTTON_STYLE}>
            Rename
          </button>
        )}
        {!builtIn && (
          <button type="button" data-testid="theme-delete" disabled={busy} onClick={onDelete} className={BUTTON_CLASS} style={BUTTON_STYLE}>
            Delete
          </button>
        )}
        <button type="button" data-testid="theme-export" disabled={busy} onClick={onExport} className={BUTTON_CLASS} style={BUTTON_STYLE}>
          Export…
        </button>
        <button type="button" data-testid="theme-import-file" disabled={busy} onClick={onImportFile} className={BUTTON_CLASS} style={BUTTON_STYLE}>
          Import file…
        </button>
        <button type="button" data-testid="theme-import-paste" disabled={busy} onClick={() => toggle('paste')} className={BUTTON_CLASS} style={BUTTON_STYLE}>
          Paste JSON
        </button>
      </div>
      {open === 'duplicate' && (
        <DuplicateThemeForm
          initialName={defaultDuplicateName(theme.name)}
          busy={busy}
          onSubmit={(name, mode) => {
            onDuplicate(name, mode);
            close();
          }}
          onCancel={close}
        />
      )}
      {open === 'rename' && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = renameText.trim();
            if (name) {
              onRename(name);
              close();
            }
          }}
        >
          <input
            data-testid="rename-name"
            value={renameText}
            maxLength={100}
            onChange={(e) => setRenameText(e.target.value)}
            className="flex-1 rounded-md border px-2 py-1 text-sm"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          />
          <button type="submit" data-testid="rename-submit" disabled={busy || !renameText.trim()} className={BUTTON_CLASS} style={BUTTON_STYLE}>
            Save
          </button>
          <button type="button" onClick={close} className={BUTTON_CLASS} style={{ color: 'var(--color-text-secondary)' }}>
            Cancel
          </button>
        </form>
      )}
      {open === 'paste' && (
        <PasteThemeForm
          busy={busy}
          onSubmit={(text) => {
            onImportText(text);
            close();
          }}
          onCancel={close}
        />
      )}
    </div>
  );
};
```

Prettier will reflow the long JSX lines. That's fine.

`ThemeProblems.tsx`:

```tsx
/**
 * ThemeProblems - theme files with errors or warnings. Files the app can't load or delete
 * (bad file name, built-in name) can be shown in the folder to fix by hand.
 */

import type { ThemeFileProblem } from '@renderer/utils/themeOptions';

interface ThemeProblemsProps {
  readonly problems: readonly ThemeFileProblem[];
  readonly canReveal: boolean;
  readonly onReveal: (id: string) => void;
}

export const ThemeProblems = ({
  problems,
  canReveal,
  onReveal,
}: ThemeProblemsProps): React.JSX.Element | null => {
  if (problems.length === 0) return null;
  return (
    <div className="py-2 text-xs">
      <div style={{ color: 'var(--color-text-muted)' }}>
        Some theme files have problems. Fix or delete them in the themes folder.
      </div>
      {problems.map((problem) => (
        <div key={problem.id} className="flex items-start gap-2 break-words py-0.5">
          <div className="min-w-0 flex-1">
            <span style={{ color: 'var(--warning-text)' }}>{problem.name}: </span>
            <span style={{ color: 'var(--color-text-muted)' }}>{problem.errors.join(' · ')}</span>
          </div>
          {canReveal && (
            <button
              type="button"
              data-testid={`theme-problem-reveal-${problem.id}`}
              onClick={() => onReveal(problem.id)}
              className="shrink-0 underline"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Show file
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
```

`AppearanceSection.tsx`: add the actions, problems, the message line and drop-to-import. Select the new slice actions in the `useShallow` block (`duplicateTheme`, `renameTheme`, `deleteTheme`, `exportTheme`, `importThemeFromFile`, `importThemeFromText`, `revealThemeFile`). Then add:

```tsx
  const [message, setMessage] = useState<ImportMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const problems = useMemo(() => themeFileProblems(themeList), [themeList]);
  const builtIn = isBuiltinThemeId(theme.id);

  /** Runs one action at a time and shows its message */
  const run = useCallback(async (action: () => Promise<ImportMessage | null>) => {
    setBusy(true);
    try {
      setMessage(await action());
    } finally {
      setBusy(false);
    }
  }, []);

  const handleDuplicate = (name: string, mode: ThemeDuplicateMode): void =>
    void run(async () => {
      const result = await duplicateTheme(theme.id, name, mode);
      if (result.ok) onThemeChange(result.data.id);
      return actionMessage(result, `Created "${name}"`, 'Duplicate failed');
    });

  const handleRename = (name: string): void =>
    void run(async () => actionMessage(await renameTheme(theme.id, name), 'Renamed', 'Rename failed'));

  const handleDelete = (): void =>
    void run(async () => {
      const ok = await confirm({
        title: 'Delete theme?',
        message: `"${theme.name}" will be removed from the themes folder.`,
        confirmLabel: 'Delete',
        variant: 'danger',
      });
      if (!ok) return null;
      onThemeChange(DEFAULT_THEME_ID);
      return actionMessage(await deleteTheme(theme.id), `Deleted "${theme.name}"`, 'Delete failed');
    });

  const handleExport = (): void =>
    void run(async () => {
      const result = await exportTheme(theme.id);
      if (result.ok && result.data === null) return null;
      return actionMessage(result, result.ok ? `Exported to ${result.data}` : '', 'Export failed');
    });

  const handleImportFile = (): void =>
    void run(async () => {
      const result = await importThemeFromFile();
      return result ? describeImportResult(result) : null;
    });

  const handleImportText = (text: string): void =>
    void run(async () => {
      const result = await importThemeFromText(text);
      return result ? describeImportResult(result) : null;
    });

  const handleReveal = (stem: string): void =>
    void run(async () => {
      const result = await revealThemeFile(stem);
      return result.ok ? null : actionMessage(result, '', 'Could not show the file');
    });

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    if (!canEditFiles) return;
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (!file) return;
    void run(async () => {
      const read = await readDroppedThemeFile(file);
      if ('error' in read) return { kind: 'error', title: 'Import failed', details: [read.error] };
      const result = await importThemeFromText(read.text);
      return result ? describeImportResult(result) : null;
    });
  };
```

Wrap the section's root in `<div onDragOver={(e) => canEditFiles && e.preventDefault()} onDrop={handleDrop}>`. Below `ThemePicker` render:

```tsx
      {canEditFiles && (
        <ThemeActions
          theme={theme}
          builtIn={builtIn}
          busy={busy || saving}
          onDuplicate={handleDuplicate}
          onRename={handleRename}
          onDelete={handleDelete}
          onExport={handleExport}
          onImportFile={handleImportFile}
          onImportText={handleImportText}
        />
      )}
      {message && (
        <div className="py-2 text-xs" role="status">
          <div
            className="break-words font-medium"
            style={{
              color:
                message.kind === 'error' ? 'var(--tool-result-error-text)' : 'var(--color-text)',
            }}
          >
            {message.title}
          </div>
          {message.details.map((line, i) => (
            <div key={`${i}-${line}`} className="break-words" style={{ color: 'var(--color-text-muted)' }}>
              {line}
            </div>
          ))}
        </div>
      )}
      {/* the missing-theme note from Task 6 stays here */}
      <ThemeProblems problems={problems} canReveal={canEditFiles} onReveal={handleReveal} />
```

A successful import does not switch themes (unchanged from Plan 2). The folder watcher refreshes the list and the user clicks the new row.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/utils/themeOptions.test.ts test/renderer/components/settings/appearance/`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/renderer/components/settings/appearance/ src/renderer/utils/themeOptions.ts test/renderer/
git commit -m "feat(theme): duplicate, rename, delete, export and import themes from Appearance"
```

---

### Task 8: Palette editor, built-in banner, save status and Revert

**Files:**
- Create: `src/renderer/components/settings/appearance/ColorField.tsx`
- Create: `src/renderer/components/settings/appearance/PaletteEditor.tsx`
- Create: `src/renderer/components/settings/appearance/EditorStatus.tsx`
- Modify: `src/renderer/components/settings/appearance/AppearanceSection.tsx`
- Test: `test/renderer/components/settings/appearance/ColorField.test.ts` (new)
- Test: `test/renderer/components/settings/appearance/PaletteEditor.test.ts` (new)
- Test: `test/renderer/components/settings/appearance/EditorStatus.test.ts` (new)

**Interfaces:**
- Consumes: `normalizeHexInput`, `pickerHex`, `withPickerValue`, `paletteFields`, `setPaletteSlot` (Task 3); `updateThemeDraft`, `revertThemeEdits`, `themeSaveStatus`, `themeSaveError`, `themeRevertSnapshots` (Task 5).
- Produces:
  - `ColorField` props: `{ label: string; value: string | null; effective: string; disabled?: boolean; clearable?: boolean; onChange: (value: string | null) => void; testId: string }`. Its parts are `<testId>-swatch` (`data-fallback="true"` when `value` is null), `<testId>-picker` (`input type="color"`) and `<testId>-hex` (text input, `aria-invalid` when the text is not a hex color).
    - The hex field commits on Enter or blur and reverts on Escape. Empty commits `null` when `clearable`, otherwise it restores the value. Invalid text is not committed.
    - Each picker change commits right away, keeping the old alpha.
  - `PaletteEditor` props: `{ theme: ThemeFile; readOnly: boolean; onChange: (theme: ThemeFile) => void }`. Fields use `testId` `palette-<slot>`.
  - `EditorStatus` props: `{ builtIn: boolean; canEditFiles: boolean; status: ThemeSaveStatus; error: string | null; canRevert: boolean; onRevert: () => void }`. The Revert button has `data-testid="theme-revert"`.

- [ ] **Step 1: Write the failing tests**

`ColorField.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ColorField } from '../../../../../src/renderer/components/settings/appearance/ColorField';

import {
  blurElement,
  byTestId,
  pressKey,
  render,
  type Rendered,
  typeInto,
} from './render';

function field(overrides: Partial<Parameters<typeof ColorField>[0]> = {}) {
  return React.createElement(ColorField, {
    label: 'Red',
    value: '#ff0000',
    effective: '#ff0000',
    clearable: true,
    onChange: vi.fn(),
    testId: 'c',
    ...overrides,
  });
}

describe('ColorField', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('commits a normalized hex on Enter', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex');
    await typeInto(hex, 'AABBCC80');
    await pressKey(hex, 'Enter');
    expect(onChange).toHaveBeenCalledWith('#aabbcc80');
  });

  it('commits on blur', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex');
    await typeInto(hex, '#00ff00');
    await blurElement(hex);
    expect(onChange).toHaveBeenCalledWith('#00ff00');
  });

  it('flags invalid text and does not commit it', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex')!;
    await typeInto(hex, 'nope');
    await pressKey(hex, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(hex.getAttribute('aria-invalid')).toBe('true');
  });

  it('clears an optional slot and restores a required one', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    await typeInto(byTestId(view.container, 'c-hex'), '');
    await pressKey(byTestId(view.container, 'c-hex'), 'Enter');
    expect(onChange).toHaveBeenCalledWith(null);
    await view.unmount();

    const required = vi.fn();
    view = await render(field({ onChange: required, clearable: false }));
    const hex = byTestId(view.container, 'c-hex') as HTMLInputElement;
    await typeInto(hex, '');
    await pressKey(hex, 'Enter');
    expect(required).not.toHaveBeenCalled();
    expect(hex.value).toBe('#ff0000');
  });

  it('keeps alpha when the picker changes', async () => {
    const onChange = vi.fn();
    view = await render(field({ value: '#ff000080', effective: '#ff000080', onChange }));
    const picker = byTestId(view.container, 'c-picker') as HTMLInputElement;
    expect(picker.value).toBe('#ff0000');
    await typeInto(picker, '#00ff00');
    expect(onChange).toHaveBeenCalledWith('#00ff0080');
  });

  it('shows the fallback dimmed when the slot is empty', async () => {
    view = await render(field({ value: null, effective: '#123456' }));
    expect(byTestId(view.container, 'c-swatch')!.dataset.fallback).toBe('true');
    expect((byTestId(view.container, 'c-hex') as HTMLInputElement).placeholder).toBe('#123456');
  });

  it('disables both inputs', async () => {
    view = await render(field({ disabled: true }));
    expect((byTestId(view.container, 'c-hex') as HTMLInputElement).disabled).toBe(true);
    expect((byTestId(view.container, 'c-picker') as HTMLInputElement).disabled).toBe(true);
  });
});
```

`PaletteEditor.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PaletteEditor } from '../../../../../src/renderer/components/settings/appearance/PaletteEditor';

import { allByTestId, byTestId, pressKey, render, type Rendered, typeInto } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

describe('PaletteEditor', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows 13 slots and sends the edited theme', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(PaletteEditor, { theme: mine, readOnly: false, onChange }));
    expect(allByTestId(view.container, 'palette-').filter((el) => el.dataset.testid!.endsWith('-hex'))).toHaveLength(13);
    await typeInto(byTestId(view.container, 'palette-red-hex'), '#ff5555');
    await pressKey(byTestId(view.container, 'palette-red-hex'), 'Enter');
    expect(onChange).toHaveBeenCalledWith({ ...mine, palette: { ...mine.palette, red: '#ff5555' } });
  });

  it('is read-only for built-ins', async () => {
    view = await render(React.createElement(PaletteEditor, { theme: mine, readOnly: true, onChange: vi.fn() }));
    const inputs = [...view.container.querySelectorAll('input')];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.disabled)).toBe(true);
  });
});
```

`EditorStatus.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditorStatus } from '../../../../../src/renderer/components/settings/appearance/EditorStatus';

import { byTestId, click, render, type Rendered } from './render';

function status(overrides: Partial<Parameters<typeof EditorStatus>[0]> = {}) {
  return React.createElement(EditorStatus, {
    builtIn: false,
    canEditFiles: true,
    status: 'idle',
    error: null,
    canRevert: false,
    onRevert: vi.fn(),
    ...overrides,
  });
}

describe('EditorStatus', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows the built-in banner', async () => {
    view = await render(status({ builtIn: true }));
    expect(view.container.textContent).toContain('Built-in theme. Duplicate to edit.');
  });

  it('says editing needs the desktop app in browser mode', async () => {
    view = await render(status({ builtIn: true, canEditFiles: false }));
    expect(view.container.textContent).toContain('Built-in theme.');
    expect(view.container.textContent).not.toContain('Duplicate to edit.');
  });

  it('shows save progress and errors', async () => {
    view = await render(status({ status: 'saving' }));
    expect(view.container.textContent).toContain('Saving…');
    await view.rerender(status({ status: 'saved' }));
    expect(view.container.textContent).toContain('Saved');
    await view.rerender(status({ status: 'error', error: 'disk full' }));
    expect(view.container.textContent).toContain('Could not save: disk full');
  });

  it('offers Revert after an edit', async () => {
    const onRevert = vi.fn();
    view = await render(status({ canRevert: true, onRevert }));
    expect(byTestId(view.container, 'theme-revert')!.textContent).toBe('Revert');
    await click(byTestId(view.container, 'theme-revert'));
    expect(onRevert).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm vitest run test/renderer/components/settings/appearance/`
Expected: the new tests FAIL, because the modules are missing.

- [ ] **Step 3: Implement**

`ColorField.tsx`:

```tsx
/**
 * ColorField - a color with a swatch, the native picker and a hex field.
 * The hex field takes #rgb, #rrggbb or #rrggbbaa. It commits on Enter or blur and reverts on Escape.
 * The native picker has no alpha, so a picker change keeps the previous alpha.
 */

import { useEffect, useState } from 'react';

import { normalizeHexInput, pickerHex, withPickerValue } from '@shared/theme/edit';

interface ColorFieldProps {
  readonly label: string;
  /** The value in the file, or null when a fallback is in use */
  readonly value: string | null;
  /** The color in use */
  readonly effective: string;
  readonly disabled?: boolean;
  /** Empty text clears the value */
  readonly clearable?: boolean;
  readonly onChange: (value: string | null) => void;
  readonly testId: string;
}

export const ColorField = ({
  label,
  value,
  effective,
  disabled = false,
  clearable = false,
  onChange,
  testId,
}: ColorFieldProps): React.JSX.Element => {
  const [text, setText] = useState(value ?? '');
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value ?? '');
    setInvalid(false);
  }, [value]);

  const commit = (): void => {
    const trimmed = text.trim();
    if (trimmed === '') {
      if (clearable) {
        if (value !== null) onChange(null);
      } else {
        setText(value ?? '');
      }
      setInvalid(false);
      return;
    }
    const hex = normalizeHexInput(trimmed);
    if (!hex) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(hex);
    if (hex !== value) onChange(hex);
  };

  return (
    <label className="flex items-center gap-2 py-1 text-sm" style={{ color: 'var(--color-text)' }}>
      <span
        data-testid={`${testId}-swatch`}
        data-fallback={value === null ? 'true' : undefined}
        className="size-5 shrink-0 rounded-sm border"
        style={{
          backgroundColor: effective,
          borderColor: 'var(--color-border-emphasis)',
          opacity: value === null ? 0.5 : 1,
        }}
        aria-hidden="true"
      />
      <span className="w-28 shrink-0 truncate">{label}</span>
      <input
        type="color"
        data-testid={`${testId}-picker`}
        aria-label={`${label} color picker`}
        value={pickerHex(value ?? effective)}
        disabled={disabled}
        onChange={(e) => onChange(withPickerValue(e.target.value, value))}
        className="h-6 w-8 shrink-0 cursor-pointer bg-transparent disabled:cursor-default"
      />
      <input
        type="text"
        data-testid={`${testId}-hex`}
        aria-label={`${label} hex`}
        aria-invalid={invalid}
        value={text}
        placeholder={effective}
        disabled={disabled}
        spellCheck={false}
        maxLength={9}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setText(value ?? '');
            setInvalid(false);
          }
        }}
        className="w-28 rounded-md border px-2 py-0.5 font-mono text-xs disabled:opacity-60"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: invalid ? 'var(--tool-result-error-text)' : 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      />
    </label>
  );
};
```

`PaletteEditor.tsx`:

```tsx
/**
 * PaletteEditor - the 13 palette slots. Empty optional slots show their fallback, dimmed.
 */

import { useMemo } from 'react';

import { paletteFields, setPaletteSlot } from '@shared/theme/edit';

import { ColorField } from './ColorField';

import type { PaletteSlot, ThemeFile } from '@shared/theme/types';

const SLOT_LABELS: Record<PaletteSlot, string> = {
  background: 'Background',
  foreground: 'Foreground',
  selection: 'Selection',
  currentLine: 'Current line',
  comment: 'Comment',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  cyan: 'Cyan',
  blue: 'Blue',
  purple: 'Purple',
  pink: 'Pink',
};

interface PaletteEditorProps {
  readonly theme: ThemeFile;
  readonly readOnly: boolean;
  readonly onChange: (theme: ThemeFile) => void;
}

export const PaletteEditor = ({
  theme,
  readOnly,
  onChange,
}: PaletteEditorProps): React.JSX.Element => {
  const fields = useMemo(() => paletteFields(theme), [theme]);
  return (
    <div className="grid grid-cols-1 gap-x-6 py-2 md:grid-cols-2">
      {fields.map((f) => (
        <ColorField
          key={f.slot}
          testId={`palette-${f.slot}`}
          label={SLOT_LABELS[f.slot]}
          value={f.value}
          effective={f.effective}
          clearable={!f.required}
          disabled={readOnly}
          onChange={(value) => onChange(setPaletteSlot(theme, f.slot, value))}
        />
      ))}
    </div>
  );
};
```

`EditorStatus.tsx`:

```tsx
/**
 * EditorStatus - the built-in banner, autosave progress and Revert.
 */

import type { ThemeSaveStatus } from '@renderer/store/slices/themeSlice';

interface EditorStatusProps {
  readonly builtIn: boolean;
  readonly canEditFiles: boolean;
  readonly status: ThemeSaveStatus;
  readonly error: string | null;
  readonly canRevert: boolean;
  readonly onRevert: () => void;
}

function statusText(status: ThemeSaveStatus, error: string | null): string | null {
  if (status === 'pending' || status === 'saving') return 'Saving…';
  if (status === 'saved') return 'Saved';
  if (status === 'error') return `Could not save: ${error ?? 'unknown error'}`;
  return null;
}

export const EditorStatus = ({
  builtIn,
  canEditFiles,
  status,
  error,
  canRevert,
  onRevert,
}: EditorStatusProps): React.JSX.Element | null => {
  if (builtIn) {
    return (
      <div
        className="my-2 rounded-md border px-3 py-2 text-xs"
        style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)' }}
      >
        {canEditFiles ? 'Built-in theme. Duplicate to edit.' : 'Built-in theme. Theme editing needs the desktop app.'}
      </div>
    );
  }
  const text = statusText(status, error);
  if (!text && !canRevert) return null;
  return (
    <div className="flex items-center gap-3 py-1 text-xs" role="status">
      {text && (
        <span
          style={{
            color: status === 'error' ? 'var(--tool-result-error-text)' : 'var(--color-text-muted)',
          }}
        >
          {text}
        </span>
      )}
      {canRevert && (
        <button
          type="button"
          data-testid="theme-revert"
          onClick={onRevert}
          className="underline"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Revert
        </button>
      )}
    </div>
  );
};
```

`AppearanceSection.tsx`: select `themeSaveStatus`, `themeSaveError`, `themeRevertSnapshots`, `updateThemeDraft` and `revertThemeEdits`, and add:

```tsx
  // A missing theme file falls back to Default Dark: theme.id differs from themeId, so not editable
  const editable = canEditFiles && theme.id === themeId && !builtIn;
```

After the problems list:

```tsx
      <SettingsSectionHeader title="Palette" />
      <EditorStatus
        builtIn={builtIn}
        canEditFiles={canEditFiles}
        status={themeSaveStatus}
        error={themeSaveError}
        canRevert={editable && theme.id in themeRevertSnapshots}
        onRevert={() => void revertThemeEdits(theme.id)}
      />
      <PaletteEditor theme={theme} readOnly={!editable} onChange={updateThemeDraft} />
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/components/settings/appearance/`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/renderer/components/settings/appearance/ test/renderer/components/settings/appearance/
git commit -m "feat(theme): live palette editor with autosave and Revert"
```

---

### Task 9: Advanced roles and pinned variables

**Files:**
- Create: `src/renderer/components/settings/appearance/RoleField.tsx`
- Create: `src/renderer/components/settings/appearance/AdvancedRoles.tsx`
- Modify: `src/renderer/components/settings/appearance/AppearanceSection.tsx`
- Test: `test/renderer/components/settings/appearance/AdvancedRoles.test.ts` (new)

**Interfaces:**
- Consumes: `ROLE_GROUPS`, `roleFields`, `paletteFields`, `pinnedVariables`, `setRole`, `unpinVariable`, `unpinAll`, `lockedColorsMessage` (Task 3); `ColorField` (Task 8); `isPaletteSlot` (`@shared/theme/palette`); `isRoleKey` (`@shared/theme/roles`); `isHexColor` (`@shared/theme/schema`).
- Produces:
  - `RoleField` props: `{ model: RoleFieldModel; palette: readonly PaletteFieldModel[]; disabled: boolean; onChange: (value: string | null) => void }`. Its select is `data-testid="role-<key>-source"`, with options `''` (Derived), each palette slot, and `'#custom'` (Custom color). When the file's value is another role, it also has `role:<key>` ("Same as <key>"). With Custom color it shows a `ColorField` with `testId` `role-<key>`.
  - `AdvancedRoles` props: `{ theme: ThemeFile; readOnly: boolean; onChange: (theme: ThemeFile) => void }`.
    - The pin banner (`data-testid="pins-banner"`) and its `Unpin all` button (`pins-unpin-all`) show whenever the theme has pins, even while the section is collapsed.
    - The section starts collapsed. The toggle is `advanced-toggle`.
    - Each pin row has an `Unpin` button (`pin-unpin-<name>`).

- [ ] **Step 1: Write the failing test**

`AdvancedRoles.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdvancedRoles } from '../../../../../src/renderer/components/settings/appearance/AdvancedRoles';

import { byTestId, click, render, type Rendered, selectValue } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const pinned: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
  roles: { accent: 'pink', '--prose-body': '#eeeeee', '--color-text': '#ffffff' },
};

describe('AdvancedRoles', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows the locked colors banner while collapsed', async () => {
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange: vi.fn() }));
    expect(byTestId(view.container, 'pins-banner')!.textContent).toContain(
      '2 colors are locked and ignore palette edits'
    );
    expect(byTestId(view.container, 'role-accent-source')).toBeNull();
  });

  it('unpins everything or one variable', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange }));
    await click(byTestId(view.container, 'pins-unpin-all'));
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: { accent: 'pink' } });

    await click(byTestId(view.container, 'advanced-toggle'));
    await click(byTestId(view.container, 'pin-unpin---prose-body'));
    expect(onChange).toHaveBeenLastCalledWith({
      ...pinned,
      roles: { accent: 'pink', '--color-text': '#ffffff' },
    });
  });

  it('sets a role to a slot, to derived, and to a custom color', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange }));
    await click(byTestId(view.container, 'advanced-toggle'));
    const source = byTestId(view.container, 'role-accent-source') as HTMLSelectElement;
    expect(source.value).toBe('pink');

    await selectValue(source, 'cyan');
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: { ...pinned.roles, accent: 'cyan' } });

    await selectValue(source, '');
    const { accent: _a, ...rest } = pinned.roles!;
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: rest });

    await selectValue(byTestId(view.container, 'role-link-source'), '#custom');
    const call = onChange.mock.lastCall![0] as ThemeFile;
    expect(call.roles!.link).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('disables everything when read-only', async () => {
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: true, onChange: vi.fn() }));
    expect((byTestId(view.container, 'pins-unpin-all') as HTMLButtonElement).disabled).toBe(true);
    await click(byTestId(view.container, 'advanced-toggle'));
    expect((byTestId(view.container, 'role-accent-source') as HTMLSelectElement).disabled).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run test/renderer/components/settings/appearance/AdvancedRoles.test.ts`
Expected: FAIL, because the module is missing.

- [ ] **Step 3: Implement**

`RoleField.tsx`:

```tsx
/**
 * RoleField - one role: derived, a palette slot, or a custom color.
 */

import { isPaletteSlot } from '@shared/theme/palette';
import { isRoleKey } from '@shared/theme/roles';
import { isHexColor } from '@shared/theme/schema';

import { ColorField } from './ColorField';

import type { PaletteFieldModel, RoleFieldModel } from '@shared/theme/edit';

const DERIVED = '';
const CUSTOM = '#custom';

interface RoleFieldProps {
  readonly model: RoleFieldModel;
  readonly palette: readonly PaletteFieldModel[];
  readonly disabled: boolean;
  readonly onChange: (value: string | null) => void;
}

function sourceOf(value: string | null): string {
  if (value === null) return DERIVED;
  if (isPaletteSlot(value)) return value;
  if (isRoleKey(value)) return `role:${value}`;
  return CUSTOM;
}

export const RoleField = ({
  model,
  palette,
  disabled,
  onChange,
}: RoleFieldProps): React.JSX.Element => {
  const source = sourceOf(model.value);

  const handleSource = (next: string): void => {
    if (next === source) return;
    if (next === DERIVED) onChange(null);
    else if (next === CUSTOM) {
      onChange(model.value && isHexColor(model.value) ? model.value : model.effective);
    } else if (!next.startsWith('role:')) onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 py-0.5 text-xs">
      <span
        className="size-4 shrink-0 rounded-sm border"
        style={{ backgroundColor: model.effective, borderColor: 'var(--color-border-emphasis)' }}
        aria-hidden="true"
      />
      <span className="w-44 shrink-0 truncate font-mono" style={{ color: 'var(--color-text)' }}>
        {model.key}
      </span>
      <select
        data-testid={`role-${model.key}-source`}
        aria-label={`${model.key} source`}
        value={source}
        disabled={disabled}
        onChange={(e) => handleSource(e.target.value)}
        className="rounded-md border px-1 py-0.5 disabled:opacity-60"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        <option value={DERIVED}>Derived</option>
        {palette.map((p) => (
          <option key={p.slot} value={p.slot}>
            {p.slot}
          </option>
        ))}
        <option value={CUSTOM}>Custom color</option>
        {source.startsWith('role:') && <option value={source}>Same as {model.value}</option>}
      </select>
      {source === CUSTOM && (
        <ColorField
          testId={`role-${model.key}`}
          label="Color"
          value={model.value}
          effective={model.effective}
          disabled={disabled}
          clearable
          onChange={onChange}
        />
      )}
    </div>
  );
};
```

`AdvancedRoles.tsx`:

```tsx
/**
 * AdvancedRoles - every role by group, plus pinned variables (locked colors).
 * The banner stays visible while collapsed, because locked colors ignore palette edits.
 */

import { useMemo, useState } from 'react';

import {
  lockedColorsMessage,
  paletteFields,
  pinnedVariables,
  ROLE_GROUPS,
  roleFields,
  setRole,
  unpinAll,
  unpinVariable,
} from '@shared/theme/edit';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { RoleField } from './RoleField';

import type { ThemeFile } from '@shared/theme/types';

interface AdvancedRolesProps {
  readonly theme: ThemeFile;
  readonly readOnly: boolean;
  readonly onChange: (theme: ThemeFile) => void;
}

export const AdvancedRoles = ({
  theme,
  readOnly,
  onChange,
}: AdvancedRolesProps): React.JSX.Element => {
  const [open, setOpen] = useState(false);
  const pins = useMemo(() => pinnedVariables(theme), [theme]);
  const roles = useMemo(() => roleFields(theme), [theme]);
  const palette = useMemo(() => paletteFields(theme), [theme]);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div className="py-2">
      {pins.length > 0 && (
        <div
          data-testid="pins-banner"
          className="mb-2 flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs"
          style={{ borderColor: 'var(--warning-border, var(--color-border))', color: 'var(--color-text-secondary)' }}
        >
          <span>{lockedColorsMessage(pins.length)}</span>
          <button
            type="button"
            data-testid="pins-unpin-all"
            disabled={readOnly}
            onClick={() => onChange(unpinAll(theme))}
            className="shrink-0 underline disabled:no-underline disabled:opacity-50"
          >
            Unpin all
          </button>
        </div>
      )}
      <button
        type="button"
        data-testid="advanced-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-sm"
        style={{ color: 'var(--color-text)' }}
      >
        <Chevron className="size-4" />
        Advanced roles
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-3 pl-5">
          {ROLE_GROUPS.map((group) => (
            <div key={group.id}>
              <div className="mb-1 text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                {group.label}
              </div>
              {group.keys.map((key) => (
                <RoleField
                  key={key}
                  model={roles.get(key)!}
                  palette={palette}
                  disabled={readOnly}
                  onChange={(value) => onChange(setRole(theme, key, value))}
                />
              ))}
            </div>
          ))}
          {pins.length > 0 && (
            <div>
              <div className="mb-1 text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                Locked colors
              </div>
              {pins.map((pin) => (
                <div key={pin.name} className="flex items-center gap-2 py-0.5 text-xs">
                  <span className="w-56 shrink-0 truncate font-mono" style={{ color: 'var(--color-text)' }}>
                    {pin.name}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono" style={{ color: 'var(--color-text-muted)' }}>
                    {pin.value}
                  </span>
                  <button
                    type="button"
                    data-testid={`pin-unpin-${pin.name}`}
                    disabled={readOnly}
                    onClick={() => onChange(unpinVariable(theme, pin.name))}
                    className="shrink-0 underline disabled:no-underline disabled:opacity-50"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Unpin
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
```

Check that `--warning-border` is in `cssVarMap.ts`. If it is not, use `var(--color-border-emphasis)`. Do not add new CSS variables in this plan.

`AppearanceSection.tsx`, after `PaletteEditor`:

```tsx
      <AdvancedRoles theme={theme} readOnly={!editable} onChange={updateThemeDraft} />
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/components/settings/appearance/`
Expected: all PASS.

- [ ] **Step 5: Lint, typecheck and commit**

Run: `pnpm typecheck && pnpm lint`

```bash
git add src/renderer/components/settings/appearance/ test/renderer/components/settings/appearance/
git commit -m "feat(theme): advanced role editor and locked color controls"
```

---

### Task 10: Fonts in Appearance

**Files:**
- Create: `src/renderer/components/settings/appearance/FontField.tsx`
- Create: `src/renderer/components/settings/appearance/TypographyEditor.tsx`
- Modify: `src/renderer/components/settings/appearance/AppearanceSection.tsx`
- Test: `test/renderer/components/settings/appearance/TypographyEditor.test.ts` (new)

**Interfaces:**
- Consumes: `Typography`, `isSafeFontFamily`, `fontStack`, `DEFAULT_UI_FONT_STACK`, `DEFAULT_CODE_FONT_STACK`, `UI_FONT_SUGGESTIONS`, `CODE_FONT_SUGGESTIONS` (Task 4); `onTypographyChange` prop (Task 6).
- Produces:
  - `FontField` props: `{ id: 'ui' | 'code'; label: string; description: string; value: string | null; fallback: string; suggestions: readonly string[]; disabled: boolean; onChange: (value: string | null) => void }`.
    - Its parts are `font-<id>-input` (with `list` pointing at a datalist `font-<id>-suggestions`), `font-<id>-reset` (shown when `value` is set) and `font-<id>-preview`.
    - It commits on Enter or blur. Empty commits `null`. Unsafe text sets `aria-invalid` and shows `Use a font name or a comma-separated list of fonts.`
  - `TypographyEditor` props: `{ typography: Typography; disabled: boolean; onChange: (typography: Typography) => void }`.

- [ ] **Step 1: Write the failing test**

`TypographyEditor.test.ts`:

```ts
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TypographyEditor } from '../../../../../src/renderer/components/settings/appearance/TypographyEditor';
import { CODE_FONT_SUGGESTIONS } from '../../../../../src/shared/theme/typography';

import { blurElement, byTestId, click, pressKey, render, type Rendered, typeInto } from './render';

describe('TypographyEditor', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  const base = { uiFont: null, codeFont: 'Fira Code' };

  it('commits a trimmed font on Enter, keeping the other font', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    await typeInto(byTestId(view.container, 'font-ui-input'), '  Inter  ');
    await pressKey(byTestId(view.container, 'font-ui-input'), 'Enter');
    expect(onChange).toHaveBeenCalledWith({ uiFont: 'Inter', codeFont: 'Fira Code' });
  });

  it('commits null for empty text on blur', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    await typeInto(byTestId(view.container, 'font-code-input'), '');
    await blurElement(byTestId(view.container, 'font-code-input'));
    expect(onChange).toHaveBeenCalledWith({ uiFont: null, codeFont: null });
  });

  it('refuses unsafe values', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    const input = byTestId(view.container, 'font-ui-input')!;
    await typeInto(input, 'Inter; color: red');
    await pressKey(input, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(view.container.textContent).toContain('Use a font name or a comma-separated list of fonts.');
  });

  it('resets to the default and suggests fonts', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    expect(byTestId(view.container, 'font-ui-reset')).toBeNull();
    await click(byTestId(view.container, 'font-code-reset'));
    expect(onChange).toHaveBeenCalledWith({ uiFont: null, codeFont: null });
    const options = [...view.container.querySelectorAll('#font-code-suggestions option')].map(
      (o) => (o as HTMLOptionElement).value
    );
    expect(options).toEqual([...CODE_FONT_SUGGESTIONS]);
  });

  it('previews the code font with its fallback', async () => {
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange: vi.fn() }));
    expect(byTestId(view.container, 'font-code-preview')!.style.fontFamily).toContain('Fira Code');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run test/renderer/components/settings/appearance/TypographyEditor.test.ts`
Expected: FAIL, because the module is missing.

- [ ] **Step 3: Implement**

`FontField.tsx`:

```tsx
/**
 * FontField - a CSS font-family list with suggestions, a preview and a reset.
 * Empty means the built-in stack. The user's font always keeps the built-in stack as a fallback.
 */

import { useEffect, useState } from 'react';

import { fontStack, isSafeFontFamily } from '@shared/theme/typography';

interface FontFieldProps {
  readonly id: 'ui' | 'code';
  readonly label: string;
  readonly description: string;
  readonly value: string | null;
  readonly fallback: string;
  readonly suggestions: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (value: string | null) => void;
}

const PREVIEW: Record<FontFieldProps['id'], string> = {
  ui: 'The quick brown fox jumps over the lazy dog',
  code: 'const answer = items.filter((x) => x > 0);',
};

export const FontField = ({
  id,
  label,
  description,
  value,
  fallback,
  suggestions,
  disabled,
  onChange,
}: FontFieldProps): React.JSX.Element => {
  const [text, setText] = useState(value ?? '');
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setText(value ?? '');
    setInvalid(false);
  }, [value]);

  const commit = (): void => {
    const trimmed = text.trim();
    if (trimmed === '') {
      setInvalid(false);
      if (value !== null) onChange(null);
      return;
    }
    if (!isSafeFontFamily(trimmed)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (trimmed !== value) onChange(trimmed);
  };

  const listId = `font-${id}-suggestions`;

  return (
    <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
            {label}
          </div>
          <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {description}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            data-testid={`font-${id}-input`}
            aria-label={label}
            aria-invalid={invalid}
            list={listId}
            value={text}
            placeholder="Default"
            disabled={disabled}
            maxLength={200}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className="w-56 rounded-md border px-2 py-1 text-sm disabled:opacity-60"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: invalid ? 'var(--tool-result-error-text)' : 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          />
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {value !== null && (
            <button
              type="button"
              data-testid={`font-${id}-reset`}
              disabled={disabled}
              onClick={() => onChange(null)}
              className="text-xs underline disabled:opacity-50"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Reset
            </button>
          )}
        </div>
      </div>
      {invalid && (
        <div className="pt-1 text-xs" style={{ color: 'var(--tool-result-error-text)' }}>
          Use a font name or a comma-separated list of fonts.
        </div>
      )}
      <div
        data-testid={`font-${id}-preview`}
        className="truncate pt-2 text-sm"
        style={{ fontFamily: fontStack(value, fallback), color: 'var(--color-text-secondary)' }}
      >
        {PREVIEW[id]}
      </div>
    </div>
  );
};
```

`TypographyEditor.tsx`:

```tsx
/**
 * TypographyEditor - global UI and code fonts. They stay when the theme changes.
 */

import {
  CODE_FONT_SUGGESTIONS,
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_UI_FONT_STACK,
  type Typography,
  UI_FONT_SUGGESTIONS,
} from '@shared/theme/typography';

import { FontField } from './FontField';

interface TypographyEditorProps {
  readonly typography: Typography;
  readonly disabled: boolean;
  readonly onChange: (typography: Typography) => void;
}

export const TypographyEditor = ({
  typography,
  disabled,
  onChange,
}: TypographyEditorProps): React.JSX.Element => (
  <div>
    <FontField
      id="ui"
      label="UI font"
      description="Used for the interface and messages"
      value={typography.uiFont}
      fallback={DEFAULT_UI_FONT_STACK}
      suggestions={UI_FONT_SUGGESTIONS}
      disabled={disabled}
      onChange={(uiFont) => onChange({ ...typography, uiFont })}
    />
    <FontField
      id="code"
      label="Code font"
      description="Used for code, diffs, paths and the terminal"
      value={typography.codeFont}
      fallback={DEFAULT_CODE_FONT_STACK}
      suggestions={CODE_FONT_SUGGESTIONS}
      disabled={disabled}
      onChange={(codeFont) => onChange({ ...typography, codeFont })}
    />
  </div>
);
```

`AppearanceSection.tsx`: destructure `onTypographyChange`, and add at the end:

```tsx
      <SettingsSectionHeader title="Fonts" />
      <TypographyEditor
        typography={safeConfig.appearance.typography}
        disabled={saving}
        onChange={onTypographyChange}
      />
```

Fonts work in browser mode too, so don't gate them on `canEditFiles`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run test/renderer/components/settings/appearance/`
Expected: all PASS.

- [ ] **Step 5: Full suite, lint, typecheck, commit**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: all tests pass, 0 lint errors.

```bash
git add src/renderer/components/settings/appearance/ test/renderer/components/settings/appearance/
git commit -m "feat(theme): UI and code font settings in Appearance"
```

---

### Task 11: Docs and a live-app check

The controller runs this task. It needs the running app.

**Files:**
- Modify: `src/renderer/CLAUDE.md` (the `useTheme` line: the draft wins; fonts)
- Modify: `src/renderer/components/CLAUDE.md` (add `settings/appearance/` to the tree)
- Modify: `.claude/rules/tailwind.md` (replace "Dark/Light Theme" with themes and font variables)
- Modify: `docs/superpowers/plans/2026-12-12-themes-3-appearance.md` (append a Carry-over section)

- [ ] **Step 1: Update the docs**

`src/renderer/CLAUDE.md`, the `useTheme` bullet:

```markdown
- `useTheme` - Active theme id and `isDark` from the store (`useApplyTheme` paints the live draft from Settings → Appearance when there is one, else the built-in or custom theme file, plus the UI and code fonts; writes `#theme-vars`, sets `data-appearance`, caches for first paint)
```

`src/renderer/components/CLAUDE.md`, under `settings/`, add `│   ├── appearance/          # Appearance tab: theme picker, palette and role editors, fonts`.

`.claude/rules/tailwind.md`, replace the `## Dark/Light Theme` section with:

```markdown
## Themes and fonts
Colors come from the active theme (Settings → Appearance). `useApplyTheme` writes every variable into `<style id="theme-vars">` with a `:root:root` selector, so `index.css`'s `:root` values are only first-paint defaults. There is no `.light` class. Use `data-appearance="light"` on `<html>` for the rare light-only tweak.

Fonts: `font-sans` and `body` use `var(--font-ui, …)`, `font-mono` uses `var(--font-code, …)`. Use these instead of literal font stacks.
```

- [ ] **Step 2: Live-app check (isolated HOME, never the real `~/.claude`)**

Build and launch with the harness from Plan 2 (`$S` is the session scratchpad `themecheck` folder: `HOME=$S/home`, `--user-data-dir=$S/ud --remote-debugging-port=9333`, CDP helper `cdp.mjs`). Stop only the app you started: `pkill -f -- "--user-data-dir=$S/ud"`.

Check, with a screenshot for each:
1. Settings shows the **Appearance** tab after General. General has no Theme row and its old group is titled Display.
2. The picker lists the 5 built-ins with swatch strips, and the active one is marked. Clicking Dracula Classic switches the app.
3. On a built-in, the banner reads `Built-in theme. Duplicate to edit.` and every palette input is disabled.
4. Duplicate Default Dark with **Follow palette**. The copy is active and editable, and its file has no `--` roles. Duplicate it again with **Exact copy**. The banner reads `126 colors are locked and ignore palette edits` (or the current pin count). **Unpin all** clears it.
5. Change `background` in the palette. The app recolors live. The file updates about 0.5 s after the last change (check its mtime). **Revert** restores the file as it was.
6. Edit the theme file by hand while Settings is closed. The app follows within about a second.
7. Rename and delete a custom theme. Deleting the active theme switches to Default Dark.
8. Import by pasting VS Code JSON, and by dropping a `.json` file on the tab. Drop a 3 MB file: `File is larger than 2 MB`.
9. Put `Bad Name.json` in the themes folder. It shows under the problems list, and **Show file** reveals it.
10. Set UI font `Georgia` and code font `Courier New`. The UI, code blocks and an open terminal change. Relaunch: no flash of the old fonts. Reset both.
11. Delete the themes folder while the app runs, then add a theme file. The list updates (watcher re-armed).

- [ ] **Step 3: Append the Carry-over section to this plan**

List decisions made during execution, anything Plan 4 must handle (region editor, per-region fonts, any parked findings), and known gaps. Write dates as MM-DD-YYYY.

- [ ] **Step 4: Commit**

```bash
git add src/renderer/CLAUDE.md src/renderer/components/CLAUDE.md .claude/rules/tailwind.md docs/superpowers/plans/2026-12-12-themes-3-appearance.md
git commit -m "docs(theme): Appearance tab docs and Plan 3 carry-over"
```

---

## Spec coverage

| Spec item | Task |
|---|---|
| Appearance tab, Theme select leaves General | 6 |
| Theme picker: swatch strip, active mark, click activates | 6 |
| Duplicate with Follow palette or Exact copy | 3, 5, 7 |
| Rename, Delete, Export | 1, 2, 5, 7 |
| Import: file picker, drag-and-drop, paste JSON | 5, 7 |
| Palette grid, 13 slots, picker plus 8-digit hex, dimmed fallbacks | 3, 8 |
| Advanced roles (collapsed), same input | 3, 9 |
| Pinned variables under Advanced with unpin, banner with N and Unpin all | 3, 9 |
| Built-ins read-only with banner | 8 |
| Edits apply live, autosave after 500 ms, Revert | 5, 8 |
| Typography: UI font, code font, suggestions, survive theme switches | 4, 10 |
| `--font-ui`, `--font-code`, Tailwind sans and mono, body | 4 |
| Regions editor, per-region font and scale | Plan 4 (decided 12-12-2026) |

## Plan 2 carry-over coverage

| Carry-over item | Task |
|---|---|
| Refetch sequence counter | 5 |
| Temp-name race, non-atomic slug picking | 1 |
| Undeletable bad files: explain or offer a fix | 2, 7 (Show file) |
| `rename` drops ignored keys | 1 |
| Raw ENOENT on delete; export dialog before the id check | 1, 2 |
| `save()` without an id overwrites | 1 (and the editor always sends an id) |
| rgba swatches | 3 |
| Watcher does not re-arm | 1 |
| Test gaps: `surface.hover` fallback, schema hostile input | 3 |
| Test gap: `useApplyTheme` wiring | 5 covers `activeThemeFile`. A hook render test needs the full store and stays open. |

---

## Carry-over (written 12-12-2026, after execution)

### Decisions made during execution

- **A save clears the draft.** After an autosave the app paints the saved file again, so hand edits show up even while a Settings tab stays open in the background. Each save also refetches the list. Duplicate adds the copy to the list before it is activated. (Final review fix.)

- **Editing ends when Settings closes, not on a tab switch.** The plan's Task 6 code put the `endThemeEditing()` unmount effect in `AppearanceSection`. That reset the Revert baseline whenever you switched Settings tabs, which breaks the spec ("Revert restores the theme as it was when Settings opened"). The effect now lives in `SettingsView`.
- **Deleting a theme cancels its pending autosave first.** `deleteTheme` clears the 500 ms timer and moves the status off `pending` before its first await, so a late save cannot re-create the file. If the delete fails, the edit is saved again.
- **Extra race hardening in the theme slice**, beyond the plan: in-flight save tracking (`flushThemeSave` and `deleteTheme` wait for it), `forget` also drops the theme from `customThemes`, Revert saves another theme's pending draft first, and rename also renames the Revert snapshot.
- **Text fields resync during render.** `ColorField` and `FontField` use the adjust-state-during-render pattern instead of `useEffect` plus `setState`, which the React lint rules reject.
- **`ThemeActions` is keyed by theme id**, so an open Duplicate or Rename form resets when the active theme changes.
- **`typography.test.ts` reads `tailwind.config.js` with a stubbed `require`.** The package is `"type": "module"` and the config is CommonJS, so `createRequire` could not load it.

### For Plan 4

- Regions editor, per-region font and per-region scale (moved here, decided 12-12-2026).
- The `useApplyTheme` hook render test is still open. It needs the full store.

### Known gaps and small follow-ups

Found in the live check:
- The suggested Duplicate name can repeat an existing theme name ("Default Dark copy" twice). The picker shows the id to tell them apart, but `defaultDuplicateName` could add a number.
- Built-in themes show the "126 colors are locked" banner with a disabled Unpin all. It is accurate but noisy on a theme you cannot edit.
- Revert goes back to the state before the first edit of the visit. If that first edit was Unpin all, Revert brings the pins back. This matches the spec and may surprise users.

Deferred from task reviews (full list in the SDD ledger, triaged by the final review):
- Autosave and rename can still interleave if you keep editing during a rename; a fetch started before a save can briefly show the older file.
- A draft in error status is dropped without notice when you edit another theme.
- Drop import ignores the busy state, blocks text drops into inputs, and adds one lint warning (16 total).
- `PaletteEditor` fields are keyed by slot only, so invalid text can carry over to another theme with the same color.
- Revert's snapshot is taken at the first edit of a visit. A hand edit that lands later in the same visit is not part of it, so Revert would restore the older version over it.
- Final review minors: two Settings tabs share one draft, an edit in the last 500 ms before quit is not saved, dragging the color picker repaints on every tick, a safe but invalid font name falls back to serif, and the picker marks Default Dark when the configured file is missing.
- No tests yet for several `AppearanceSection` handlers (delete switches to Default Dark, duplicate activates the copy, browser mode hides file actions).
