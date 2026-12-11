# File Viewer Pane Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** File paths in Claude's output become links. Clicking one opens the file in a "File" section at the top of the right panel. Markdown renders formatted and other text files show with syntax highlighting.

**Architecture:** The main process gets a pure `fileViewer` module, a folder-based watcher, and thin IPC handlers. These decide whether a path is viewable, read it, and watch it. Claude temp folders are added to the allowed read roots. In the renderer, a remark plugin marks paths in prose, and a `withFilePathLinks` wrapper turns marked text, path-only inline code and scheme-less markdown links into `FilePathLink`s. A link only appears once a batched, cached IPC check confirms the file is viewable. The open file per tab lives in `uiSlice`. A `FileViewerSection` in `RightPanel` renders it and reloads when the file changes.

**Tech Stack:** Electron 40, React 18, TypeScript 5, Zustand 4, Tailwind 3, react-markdown 10, remark-gfm 4, unified 11, Vitest (happy-dom), lucide-react icons.

**Spec:** `docs/superpowers/specs/2026-12-11-file-viewer-pane-design.md`

**Where this plan departs from the spec, and why:**

1. The read logic lives in a pure module, `src/main/utils/fileViewer.ts`, with thin handlers in `src/main/ipc/utility.ts`. The pure module can be tested with real temp files and no Electron mock. Its tests live in `test/main/utils/fileViewer.test.ts`, not in `test/main/ipc/`.
2. Assistant text renders through two separate component sets. `LastOutputDisplay` uses `createMarkdownComponents`. `TextItem` uses `MarkdownViewer`, which has its own `createViewerMarkdownComponents`. Neither factory is edited. Instead, a `withFilePathLinks(components)` wrapper is applied at those two call sites. Other users of `markdownComponents` (UpdateDialog, MemoryView, PluginUiRenderer and others) are unchanged.
3. `RightPanelSection` shows titles in uppercase, so the section title is "File" and the file name goes in `detail`, with the full path on hover. This is the same pattern the Terminal section uses.
4. `fileViewer` is an optional, Electron-only member of `ElectronAPI`, like `agent?`. Browser mode leaves it undefined, so it shows no links and the HTTP client needs no stubs.
5. `isPathWithinAllowedDirectories` is shared, so `shell:openPath` and `read-mentioned-file` also accept the Claude temp folders. Both are read-only.
6. Clicking a link in an unfocused split pane already focuses that pane, because `PaneView` focuses on mousedown. The File section then shows for that tab. No extra code is needed.

## Global Constraints

- Use pnpm. `pnpm` may not be on PATH in this shell, so use `corepack pnpm <script>` (for example `corepack pnpm vitest run <file>`).
- Import order: external packages, then path aliases (`@main/*`, `@renderer/*`, `@shared/*`), then relative imports.
- Renderer utils, hooks and types have no barrel exports. Import directly from the file.
- Style with theme CSS variables only (`--prose-link`, `--code-bg`, `--code-line-number`, `--highlight-bg-inactive`, `--color-text-muted`). No new theme tokens.
- Read scope: the project folder, `~/.claude`, and Claude temp folders (`/tmp/claude-*`, `/private/tmp/claude-*`). Nothing else.
- Max viewable size: 2 MB (`2 * 1024 * 1024` bytes).
- Watch events are debounced 100 ms. One watcher per open file.
- Images and binary files are never linked. Editing and multiple file tabs are out of scope.
- A candidate renders exactly as it does today until the main process confirms it is viewable, and whenever it is refused.
- Web links (`http:`, `https:`, `file:`, `mailto:`) keep opening in the system browser.
- No new dependencies. `unist-util-visit` is not a direct dependency, so the remark plugin walks the tree by hand.
- Main process handlers: try/catch, log, return a safe result.
- No em dashes in code comments or UI text.
- Every commit message ends with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Work on branch `feat/file-viewer-pane` (already checked out).

## File Map

| File | Change |
|---|---|
| `src/main/utils/pathValidation.ts` | Allow Claude temp roots |
| `src/shared/types/api.ts` | `FileViewKind`, `FileViewability`, `ReadTextFileResult`, `FileChangedEvent`, `FileViewerAPI`, `ElectronAPI.fileViewer?` |
| `src/main/utils/fileViewer.ts` (new) | `resolveViewerPath`, `checkViewable`, `checkViewableMany`, `readTextFile` |
| `src/main/utils/fileViewWatcher.ts` (new) | `FileViewWatchRegistry`: one parent-folder watcher per open file |
| `src/main/ipc/utility.ts` | `file:check-viewable`, `file:read-text`, `file:watch`, `file:unwatch` handlers |
| `src/main/ipc/CLAUDE.md` | Mention the file viewer handlers |
| `src/preload/constants/ipcChannels.ts` | `FILE_*` channel constants |
| `src/preload/index.ts` | `fileViewer` API |
| `src/renderer/utils/filePathLinks.ts` (new) | `extractFilePathCandidates`, `parseWholePathCandidate`, `resolveCandidatePath` |
| `src/renderer/utils/remarkFilePathLinks.ts` (new) | remark plugin that marks paths in prose |
| `src/renderer/utils/fileViewability.ts` (new) | Batched, cached viewability checker |
| `src/renderer/hooks/useFileViewability.ts` (new) | Hook over the shared checker |
| `src/renderer/store/slices/uiSlice.ts` | `openFilesByTab`, `openFileInPane`, `closeFilePane`, `setFilePaneView`, `FILE_SECTION_KEY` |
| `src/renderer/store/slices/tabUISlice.ts` | `cleanupTabUIState` clears the tab's open file |
| `src/renderer/store/utils/stateResetHelpers.ts` | Full reset clears `openFilesByTab` |
| `src/renderer/components/chat/FilePathLink.tsx` (new) | The clickable link |
| `src/renderer/components/chat/filePathLinkComponents.tsx` (new) | `withFilePathLinks(components)` |
| `src/renderer/components/chat/LastOutputDisplay.tsx` | Use the plugin and wrapper for text output |
| `src/renderer/components/chat/viewers/MarkdownViewer.tsx` | `linkFilePaths` prop |
| `src/renderer/components/chat/items/TextItem.tsx` | Pass `linkFilePaths` |
| `src/renderer/hooks/useOpenFileContent.ts` (new) | Load, watch and reload the open file |
| `src/renderer/components/fileViewer/TextFileView.tsx` (new) | Line-numbered, highlighted text with a target line |
| `src/renderer/components/fileViewer/FileViewerSection.tsx` (new) | The File section |
| `src/renderer/components/layout/RightPanel.tsx` | Render the File section first |
| Tests (new) | `test/main/utils/fileViewer.test.ts`, `test/main/utils/fileViewWatcher.test.ts`, `test/renderer/utils/filePathLinks.test.ts`, `test/renderer/utils/remarkFilePathLinks.test.ts`, `test/renderer/utils/fileViewability.test.ts`, `test/renderer/store/uiSlice.test.ts`, `test/renderer/components/filePathLinkComponents.test.ts` |
| Tests (extended) | `test/main/utils/pathValidation.test.ts` |

Vitest only collects `test/**/*.test.ts`, so component tests use `React.createElement`, not JSX.

---

### Task 1: Allow Claude temp folders in path validation

**Files:**
- Modify: `src/main/utils/pathValidation.ts:92-126`
- Test: `test/main/utils/pathValidation.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `isPathWithinAllowedDirectories(normalizedPath, projectPath)` also returns `true` for paths inside `/tmp/claude-*` or `/private/tmp/claude-*` (not on Windows). `validateFilePath` and `validateOpenPath` inherit this, including the realpath re-check. On macOS `/tmp` resolves to `/private/tmp`, so both parents are listed.

- [ ] **Step 1: Write the failing tests**

Append inside the top-level `describe('pathValidation', ...)` block, after the `validateOpenPath` describe. Add nothing to the imports, because `fs`, `os` and `path` are already imported.

```ts
  describe.skipIf(process.platform === 'win32')('Claude temp roots', () => {
    it('allows paths inside /private/tmp/claude-*', () => {
      expect(
        isPathWithinAllowedDirectories('/private/tmp/claude-501/s/abc/scratchpad/x.md', null)
      ).toBe(true);
    });

    it('allows paths inside /tmp/claude-*', () => {
      expect(isPathWithinAllowedDirectories('/tmp/claude-501/x.md', null)).toBe(true);
    });

    it('refuses other folders in /tmp', () => {
      expect(isPathWithinAllowedDirectories('/tmp/other/x.md', null)).toBe(false);
      expect(isPathWithinAllowedDirectories('/tmp/x.md', null)).toBe(false);
      expect(isPathWithinAllowedDirectories('/tmp/claude-/x.md', null)).toBe(false);
    });

    it('refuses look-alike parents', () => {
      expect(isPathWithinAllowedDirectories('/var/tmp/claude-501/x.md', null)).toBe(false);
      expect(isPathWithinAllowedDirectories('/tmpx/claude-501/x.md', null)).toBe(false);
    });

    describe('with real files', () => {
      let tempRoot: string;

      beforeEach(() => {
        tempRoot = fs.mkdtempSync('/tmp/claude-devtools-test-');
      });

      afterEach(() => {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      });

      it('allows a real file in a temp root (realpath may be /private/tmp)', () => {
        const file = path.join(tempRoot, 'notes.md');
        fs.writeFileSync(file, '# hi');
        expect(validateFilePath(file, null).valid).toBe(true);
      });

      it('refuses a symlink from a temp root to outside', () => {
        const link = path.join(tempRoot, 'hosts.md');
        fs.symlinkSync('/etc/hosts', link);
        expect(validateFilePath(link, null).valid).toBe(false);
      });

      it('refuses a sensitive file inside a temp root', () => {
        const envFile = path.join(tempRoot, '.env');
        fs.writeFileSync(envFile, 'SECRET=1');
        expect(validateFilePath(envFile, null).valid).toBe(false);
      });
    });
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/main/utils/pathValidation.test.ts`
Expected: FAIL. "allows paths inside /private/tmp/claude-*", "allows paths inside /tmp/claude-*" and "allows a real file in a temp root" return `false`.

- [ ] **Step 3: Implement**

In `src/main/utils/pathValidation.ts`, add above `isPathWithinAllowedDirectories`:

```ts
/** Folders that hold Claude's temp roots. macOS resolves /tmp to /private/tmp. */
const CLAUDE_TEMP_PARENTS = ['/tmp', '/private/tmp'];
const CLAUDE_TEMP_PREFIX = 'claude-';

/**
 * True when the path is inside a folder directly under /tmp or /private/tmp
 * whose name starts with "claude-" (for example a session scratchpad).
 */
function isWithinClaudeTempRoot(normalizedPath: string): boolean {
  if (process.platform === 'win32') return false;
  return CLAUDE_TEMP_PARENTS.some((parent) => {
    if (!normalizedPath.startsWith(parent + '/')) return false;
    const firstSegment = normalizedPath.slice(parent.length + 1).split('/')[0];
    return (
      firstSegment.startsWith(CLAUDE_TEMP_PREFIX) &&
      firstSegment.length > CLAUDE_TEMP_PREFIX.length
    );
  });
}
```

Update the doc comment's "Allowed directories" list to add `- Claude temp folders (/tmp/claude-*, /private/tmp/claude-*)`. Then, in `isPathWithinAllowedDirectories`, right after the `~/.claude` check:

```ts
  // Claude temp folders (scratchpads, plan drafts)
  if (isWithinClaudeTempRoot(normalizedTarget)) {
    return true;
  }
```

Also change the comment on `validateFilePath` step 3 to read `Must be within allowed directories (project, ~/.claude, or Claude temp folders)`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/main/utils/pathValidation.test.ts`
Expected: PASS, all tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/utils/pathValidation.ts test/main/utils/pathValidation.test.ts
git commit -m "feat: allow reading files in Claude temp folders

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Main-process file viewer reads

**Files:**
- Modify: `src/shared/types/api.ts` (add types before `export interface ElectronAPI`)
- Create: `src/main/utils/fileViewer.ts`
- Test: `test/main/utils/fileViewer.test.ts`

**Interfaces:**
- Consumes: `validateFilePath(filePath, projectPath): PathValidationResult` from Task 1.
- Produces (in `@shared/types/api`):
  ```ts
  export type FileViewKind = 'markdown' | 'text';
  export interface FileViewability { viewable: boolean; resolvedPath?: string; kind?: FileViewKind }
  export type FileReadFailure = 'missing' | 'too-large' | 'binary' | 'denied';
  export type ReadTextFileResult =
    | { ok: true; content: string; kind: FileViewKind; size: number; mtimeMs: number }
    | { ok: false; reason: FileReadFailure };
  ```
- Produces (in `src/main/utils/fileViewer.ts`):
  ```ts
  export const MAX_VIEWABLE_BYTES: number;            // 2 MB
  export function resolveViewerPath(filePath: string, projectRoot: string | null): string | null;
  export function checkViewable(filePath: string, projectRoot: string | null): Promise<FileViewability>;
  export function checkViewableMany(paths: string[], projectRoot: string | null): Promise<Record<string, FileViewability>>;
  export function readTextFile(filePath: string, projectRoot: string | null): Promise<ReadTextFileResult>;
  ```
  The `checkViewableMany` result is keyed by the input path exactly as given.

- [ ] **Step 1: Add the shared types**

In `src/shared/types/api.ts`, directly above the `/** Complete Electron API exposed to the renderer process via preload script. */` comment:

```ts
// =============================================================================
// File Viewer API (files Claude mentions, shown in the right pane)
// =============================================================================

export type FileViewKind = 'markdown' | 'text';

export interface FileViewability {
  viewable: boolean;
  /** Absolute path after ~ expansion and resolving against the project root */
  resolvedPath?: string;
  kind?: FileViewKind;
}

export type FileReadFailure = 'missing' | 'too-large' | 'binary' | 'denied';

export type ReadTextFileResult =
  | { ok: true; content: string; kind: FileViewKind; size: number; mtimeMs: number }
  | { ok: false; reason: FileReadFailure };
```

- [ ] **Step 2: Write the failing tests**

Create `test/main/utils/fileViewer.test.ts`:

```ts
/**
 * Tests for the file viewer's main-process reads.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  checkViewable,
  checkViewableMany,
  MAX_VIEWABLE_BYTES,
  readTextFile,
  resolveViewerPath,
} from '../../../src/main/utils/fileViewer';
import { setClaudeBasePathOverride } from '../../../src/main/utils/pathDecoder';

describe('fileViewer', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-project-'));
    setClaudeBasePathOverride(path.join(projectRoot, 'no-claude-here'));
    fs.mkdirSync(path.join(projectRoot, 'src'));
    fs.writeFileSync(path.join(projectRoot, 'notes.md'), '# Notes\n\nHello');
    fs.writeFileSync(path.join(projectRoot, 'src', 'a.ts'), 'export const a = 1;\n');
  });

  afterEach(() => {
    setClaudeBasePathOverride(null);
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  describe('resolveViewerPath', () => {
    it('resolves relative paths against the project root', () => {
      expect(resolveViewerPath('docs/x.md', '/p')).toBe(path.resolve('/p/docs/x.md'));
    });

    it('expands ~', () => {
      expect(resolveViewerPath('~/x.md', null)).toBe(path.join(os.homedir(), 'x.md'));
    });

    it('keeps absolute paths', () => {
      expect(resolveViewerPath('/a/b.md', '/p')).toBe(path.resolve('/a/b.md'));
    });

    it('returns null for a relative path without a project root', () => {
      expect(resolveViewerPath('docs/x.md', null)).toBeNull();
    });
  });

  describe('checkViewable', () => {
    it('accepts markdown with kind markdown', async () => {
      expect(await checkViewable('notes.md', projectRoot)).toEqual({
        viewable: true,
        resolvedPath: path.join(projectRoot, 'notes.md'),
        kind: 'markdown',
      });
    });

    it('accepts code with kind text', async () => {
      const result = await checkViewable(path.join(projectRoot, 'src', 'a.ts'), projectRoot);
      expect(result.viewable).toBe(true);
      expect(result.kind).toBe('text');
    });

    it('refuses binary content', async () => {
      fs.writeFileSync(path.join(projectRoot, 'blob.dat'), Buffer.from([0x00, 0x01, 0x02]));
      expect(await checkViewable('blob.dat', projectRoot)).toEqual({ viewable: false });
    });

    it('refuses image extensions even when the bytes look like text', async () => {
      fs.writeFileSync(path.join(projectRoot, 'fake.png'), 'not really a png');
      expect(await checkViewable('fake.png', projectRoot)).toEqual({ viewable: false });
    });

    it('refuses missing files, folders, and paths outside the allowed roots', async () => {
      expect((await checkViewable('nope.md', projectRoot)).viewable).toBe(false);
      expect((await checkViewable('src', projectRoot)).viewable).toBe(false);
      expect((await checkViewable('/etc/hosts', projectRoot)).viewable).toBe(false);
    });

    it('refuses files over the size limit', async () => {
      fs.writeFileSync(path.join(projectRoot, 'big.txt'), 'a'.repeat(MAX_VIEWABLE_BYTES + 1));
      expect((await checkViewable('big.txt', projectRoot)).viewable).toBe(false);
    });
  });

  describe('checkViewableMany', () => {
    it('answers every path, keyed as given', async () => {
      const result = await checkViewableMany(['notes.md', 'nope.md'], projectRoot);
      expect(result['notes.md'].viewable).toBe(true);
      expect(result['nope.md'].viewable).toBe(false);
    });
  });

  describe('readTextFile', () => {
    it('reads markdown', async () => {
      const result = await readTextFile('notes.md', projectRoot);
      expect(result).toMatchObject({ ok: true, content: '# Notes\n\nHello', kind: 'markdown' });
    });

    it('reports missing, too-large, binary, and denied', async () => {
      fs.writeFileSync(path.join(projectRoot, 'big.txt'), 'a'.repeat(MAX_VIEWABLE_BYTES + 1));
      fs.writeFileSync(path.join(projectRoot, 'blob.dat'), Buffer.from([0x00, 0x01]));
      expect(await readTextFile('nope.md', projectRoot)).toEqual({ ok: false, reason: 'missing' });
      expect(await readTextFile('big.txt', projectRoot)).toEqual({ ok: false, reason: 'too-large' });
      expect(await readTextFile('blob.dat', projectRoot)).toEqual({ ok: false, reason: 'binary' });
      expect(await readTextFile('/etc/hosts', projectRoot)).toEqual({ ok: false, reason: 'denied' });
    });
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/main/utils/fileViewer.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/main/utils/fileViewer".

- [ ] **Step 4: Implement**

Create `src/main/utils/fileViewer.ts`:

```ts
/**
 * File viewer reads.
 *
 * Decides whether a path Claude mentioned can be shown in the right pane's
 * File section, and reads it as text. Plain fs logic with no Electron, so it
 * can be tested with real temp files. IPC handlers in ipc/utility.ts wrap it.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { validateFilePath } from './pathValidation';

import type {
  FileReadFailure,
  FileViewability,
  FileViewKind,
  ReadTextFileResult,
} from '@shared/types/api';

/** Largest file the viewer shows (2 MB) */
export const MAX_VIEWABLE_BYTES = 2 * 1024 * 1024;

/** Bytes read to sniff for binary content */
const SNIFF_BYTES = 8192;

/** Most paths answered by one check call */
const MAX_PATHS_PER_CHECK = 200;

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdx']);

/** Never shown, whatever the bytes look like (images, archives, media, binaries) */
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.icns', '.tif', '.tiff', '.heic',
  '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar', '.dmg', '.iso',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.class', '.jar', '.wasm', '.node', '.pyc',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.mp4', '.mov', '.avi', '.mkv', '.wav', '.flac', '.ogg', '.webm',
  '.sqlite', '.db',
]);

const NOT_VIEWABLE: FileViewability = { viewable: false };

type Inspection =
  | { ok: true; safePath: string; size: number; mtimeMs: number; kind: FileViewKind }
  | { ok: false; reason: FileReadFailure };

function kindForPath(filePath: string): FileViewKind {
  return MARKDOWN_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ? 'markdown' : 'text';
}

/**
 * Expands ~ and resolves a relative path against the project root.
 * Returns null when the path cannot be made absolute.
 */
export function resolveViewerPath(filePath: string, projectRoot: string | null): string | null {
  if (!filePath || typeof filePath !== 'string') return null;
  if (filePath === '~' || filePath.startsWith('~/')) {
    return path.join(os.homedir(), filePath.slice(1));
  }
  if (path.isAbsolute(filePath)) return path.resolve(filePath);
  if (!projectRoot) return null;
  return path.resolve(projectRoot, filePath);
}

async function readSample(filePath: string): Promise<Buffer> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(SNIFF_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, SNIFF_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function inspect(filePath: string, projectRoot: string | null): Promise<Inspection> {
  const absolute = resolveViewerPath(filePath, projectRoot);
  if (!absolute) return { ok: false, reason: 'denied' };

  const validation = validateFilePath(absolute, projectRoot);
  if (!validation.valid || !validation.normalizedPath) return { ok: false, reason: 'denied' };
  const safePath = validation.normalizedPath;

  let stats: fs.Stats;
  try {
    stats = await fs.promises.stat(safePath);
  } catch {
    return { ok: false, reason: 'missing' };
  }
  if (!stats.isFile()) return { ok: false, reason: 'denied' };
  if (stats.size > MAX_VIEWABLE_BYTES) return { ok: false, reason: 'too-large' };
  if (BINARY_EXTENSIONS.has(path.extname(safePath).toLowerCase())) {
    return { ok: false, reason: 'binary' };
  }
  // A NUL byte in the first 8 KB means binary
  if ((await readSample(safePath)).includes(0)) return { ok: false, reason: 'binary' };

  return { ok: true, safePath, size: stats.size, mtimeMs: stats.mtimeMs, kind: kindForPath(safePath) };
}

/** Whether one path can be shown in the file viewer */
export async function checkViewable(
  filePath: string,
  projectRoot: string | null
): Promise<FileViewability> {
  try {
    const result = await inspect(filePath, projectRoot);
    return result.ok
      ? { viewable: true, resolvedPath: result.safePath, kind: result.kind }
      : NOT_VIEWABLE;
  } catch {
    return NOT_VIEWABLE;
  }
}

/** Answers many paths at once, keyed by the path as given */
export async function checkViewableMany(
  paths: string[],
  projectRoot: string | null
): Promise<Record<string, FileViewability>> {
  const unique = [...new Set(paths)].slice(0, MAX_PATHS_PER_CHECK);
  const entries = await Promise.all(
    unique.map(async (p) => [p, await checkViewable(p, projectRoot)] as const)
  );
  return Object.fromEntries(entries);
}

/** Reads a viewable file as UTF-8 text */
export async function readTextFile(
  filePath: string,
  projectRoot: string | null
): Promise<ReadTextFileResult> {
  try {
    const result = await inspect(filePath, projectRoot);
    if (!result.ok) return result;
    const content = await fs.promises.readFile(result.safePath, 'utf8');
    return { ok: true, content, kind: result.kind, size: result.size, mtimeMs: result.mtimeMs };
  } catch {
    return { ok: false, reason: 'missing' };
  }
}
```

If `corepack pnpm lint` later rewraps the `BINARY_EXTENSIONS` array one item per line, accept that formatting.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/main/utils/fileViewer.test.ts`
Expected: PASS, all tests.

- [ ] **Step 6: Commit**

```bash
git add src/shared/types/api.ts src/main/utils/fileViewer.ts test/main/utils/fileViewer.test.ts
git commit -m "feat: check and read files for the file viewer pane

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Watch an open file for changes

**Files:**
- Create: `src/main/utils/fileViewWatcher.ts`
- Test: `test/main/utils/fileViewWatcher.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  ```ts
  export const FILE_VIEW_DEBOUNCE_MS = 100;
  export class FileViewWatchRegistry {
    watch(filePath: string, onChange: () => void): string | null; // id, or null if the folder can't be watched
    unwatch(id: string): void;
    unwatchAll(): void;
    get size(): number;
  }
  ```

It watches the parent folder and filters by file name. Editors and many tools save by writing a new file and renaming it over the old one, which ends a watch on the file itself after the first save.

- [ ] **Step 1: Write the failing tests**

Create `test/main/utils/fileViewWatcher.test.ts`:

```ts
/**
 * Tests for the file viewer's single-file watcher.
 * Uses real fs events, so it waits on real time.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileViewWatchRegistry } from '../../../src/main/utils/fileViewWatcher';

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('FileViewWatchRegistry', () => {
  let dir: string;
  let file: string;
  let registry: FileViewWatchRegistry;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-watch-'));
    file = path.join(dir, 'notes.md');
    fs.writeFileSync(file, 'one');
    registry = new FileViewWatchRegistry();
  });

  afterEach(() => {
    registry.unwatchAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('calls back once for a burst of writes', async () => {
    const onChange = vi.fn();
    expect(registry.watch(file, onChange)).not.toBeNull();
    await settle(50);

    fs.writeFileSync(file, 'two');
    fs.writeFileSync(file, 'three');
    fs.writeFileSync(file, 'four');

    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 2000 });
    await settle(300);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps working after a rename-over save', async () => {
    const onChange = vi.fn();
    registry.watch(file, onChange);
    await settle(50);

    const temp = path.join(dir, 'notes.md.tmp');
    fs.writeFileSync(temp, 'two');
    fs.renameSync(temp, file);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), { timeout: 2000 });
    await settle(200);

    fs.writeFileSync(temp, 'three');
    fs.renameSync(temp, file);
    await vi.waitFor(() => expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(2), {
      timeout: 2000,
    });
  });

  it('ignores other files in the folder', async () => {
    const onChange = vi.fn();
    registry.watch(file, onChange);
    await settle(50);

    fs.writeFileSync(path.join(dir, 'other.md'), 'x');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops calling back after unwatch', async () => {
    const onChange = vi.fn();
    const id = registry.watch(file, onChange);
    await settle(50);

    registry.unwatch(id!);
    expect(registry.size).toBe(0);
    fs.writeFileSync(file, 'two');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('returns null when the folder does not exist', () => {
    expect(registry.watch(path.join(dir, 'missing', 'x.md'), vi.fn())).toBeNull();
  });
});
```

The "ignores other files" test assumes the platform reports file names. macOS and Linux do. If `filename` is null the watcher treats it as a change to be safe, and this test would fail on such a platform. That is acceptable for this app's targets.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/main/utils/fileViewWatcher.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/main/utils/fileViewWatcher".

- [ ] **Step 3: Implement**

Create `src/main/utils/fileViewWatcher.ts`:

```ts
/**
 * Watches files open in the file viewer pane.
 *
 * Watches the parent folder and filters by file name. Editors and many tools
 * save by writing a new file and renaming it over the old one, which ends a
 * watch on the file itself after the first save.
 */

import * as fs from 'fs';
import * as path from 'path';

/** Quiet period before a change is reported */
export const FILE_VIEW_DEBOUNCE_MS = 100;

interface WatchEntry {
  watcher: fs.FSWatcher;
  timer: NodeJS.Timeout | null;
}

export class FileViewWatchRegistry {
  private readonly entries = new Map<string, WatchEntry>();
  private nextId = 1;

  /** Starts watching. Returns an id for unwatch, or null when the folder can't be watched. */
  watch(filePath: string, onChange: () => void): string | null {
    const dir = path.dirname(filePath);
    const base = path.basename(filePath);
    const id = `file-view-${this.nextId++}`;

    let watcher: fs.FSWatcher;
    try {
      watcher = fs.watch(dir, (_eventType, filename) => {
        if (filename && filename !== base) return;
        const entry = this.entries.get(id);
        if (!entry) return;
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          entry.timer = null;
          onChange();
        }, FILE_VIEW_DEBOUNCE_MS);
      });
    } catch {
      return null;
    }

    watcher.on('error', () => this.unwatch(id));
    this.entries.set(id, { watcher, timer: null });
    return id;
  }

  unwatch(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.watcher.close();
    this.entries.delete(id);
  }

  unwatchAll(): void {
    for (const id of [...this.entries.keys()]) this.unwatch(id);
  }

  get size(): number {
    return this.entries.size;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/main/utils/fileViewWatcher.test.ts`
Expected: PASS, all 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/main/utils/fileViewWatcher.ts test/main/utils/fileViewWatcher.test.ts
git commit -m "feat: watch files open in the file viewer pane

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: IPC handlers, preload and API types

**Files:**
- Modify: `src/shared/types/api.ts` (add `FileChangedEvent`, `FileViewerAPI`, and `fileViewer?` on `ElectronAPI`)
- Modify: `src/preload/constants/ipcChannels.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/main/ipc/utility.ts`
- Modify: `src/main/ipc/CLAUDE.md`

**Interfaces:**
- Consumes: `checkViewableMany`, `readTextFile`, `resolveViewerPath` (Task 2), `validateFilePath` (Task 1), `FileViewWatchRegistry` (Task 3).
- Produces (in `@shared/types/api`):
  ```ts
  export interface FileChangedEvent { id: string; path: string }
  export interface FileViewerAPI {
    checkViewable: (paths: string[], projectRoot: string | null) => Promise<Record<string, FileViewability>>;
    readText: (filePath: string, projectRoot: string | null) => Promise<ReadTextFileResult>;
    watch: (filePath: string, projectRoot: string | null) => Promise<string | null>;
    unwatch: (id: string) => Promise<void>;
    onChanged: (callback: (event: FileChangedEvent) => void) => () => void;
  }
  // on ElectronAPI:
  fileViewer?: FileViewerAPI; // Electron only; undefined in browser mode
  ```
- IPC channels: `file:check-viewable`, `file:read-text`, `file:watch`, `file:unwatch`, and `file:changed` (main to renderer).

The handlers stay thin. Their logic is tested in Tasks 2 and 3, and this task is checked with `typecheck`.

- [ ] **Step 1: Add the API types**

In `src/shared/types/api.ts`, under the File Viewer types from Task 2:

```ts
/** Sent on file:changed when a watched file changes */
export interface FileChangedEvent {
  /** Watch id returned by watch() */
  id: string;
  path: string;
}

export interface FileViewerAPI {
  checkViewable: (
    paths: string[],
    projectRoot: string | null
  ) => Promise<Record<string, FileViewability>>;
  readText: (filePath: string, projectRoot: string | null) => Promise<ReadTextFileResult>;
  /** Returns a watch id, or null when the file can't be watched */
  watch: (filePath: string, projectRoot: string | null) => Promise<string | null>;
  unwatch: (id: string) => Promise<void>;
  onChanged: (callback: (event: FileChangedEvent) => void) => () => void;
}
```

In `interface ElectronAPI`, directly after the `memory: MemoryAPI;` line:

```ts
  /** Files Claude mentions, shown in the right pane (Electron only; undefined in browser/HTTP mode) */
  fileViewer?: FileViewerAPI;
```

- [ ] **Step 2: Add channel constants**

In `src/preload/constants/ipcChannels.ts`, after `MEMORY_CHANGED`:

```ts
// =============================================================================
// File viewer: files Claude mentions, shown in the right pane
// =============================================================================

/** Which of these paths can be shown */
export const FILE_CHECK_VIEWABLE = 'file:check-viewable';

/** Read a viewable file as text */
export const FILE_READ_TEXT = 'file:read-text';

/** Start watching an open file */
export const FILE_WATCH = 'file:watch';

/** Stop watching an open file */
export const FILE_UNWATCH = 'file:unwatch';

/** A watched file changed (main → renderer) */
export const FILE_CHANGED = 'file:changed';
```

- [ ] **Step 3: Expose the API in preload**

In `src/preload/index.ts`:

1. Add `FILE_CHANGED, FILE_CHECK_VIEWABLE, FILE_READ_TEXT, FILE_UNWATCH, FILE_WATCH` to the import from `./constants/ipcChannels`, in alphabetical position.
2. Add `FileChangedEvent, FileViewability, ReadTextFileResult` to the `import type { ... } from '@shared/types'` block (the one that already imports `MemoryReadFileResult`), in alphabetical position.
3. In the `electronAPI` object, directly after the closing `},` of the `memory: { ... }` block:

```ts
  // File viewer: files Claude mentions, shown in the right pane
  fileViewer: {
    checkViewable: (
      paths: string[],
      projectRoot: string | null
    ): Promise<Record<string, FileViewability>> =>
      ipcRenderer.invoke(FILE_CHECK_VIEWABLE, paths, projectRoot) as Promise<
        Record<string, FileViewability>
      >,
    readText: (filePath: string, projectRoot: string | null): Promise<ReadTextFileResult> =>
      ipcRenderer.invoke(FILE_READ_TEXT, filePath, projectRoot) as Promise<ReadTextFileResult>,
    watch: (filePath: string, projectRoot: string | null): Promise<string | null> =>
      ipcRenderer.invoke(FILE_WATCH, filePath, projectRoot) as Promise<string | null>,
    unwatch: (id: string): Promise<void> =>
      ipcRenderer.invoke(FILE_UNWATCH, id) as Promise<void>,
    onChanged: (callback: (event: FileChangedEvent) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: FileChangedEvent): void =>
        callback(data);
      ipcRenderer.on(FILE_CHANGED, listener);
      return (): void => {
        ipcRenderer.removeListener(FILE_CHANGED, listener);
      };
    },
  },
```

`@shared/types` re-exports every type in `api.ts` (`export type * from './api'`), so the new names are available there.

- [ ] **Step 4: Add the main-process handlers**

In `src/main/ipc/utility.ts`:

1. Extend the header comment's handler list:

```ts
 * - file:check-viewable: Which mentioned paths the file viewer can show
 * - file:read-text: Reads a viewable file as text
 * - file:watch / file:unwatch: Watch the file open in the viewer (events on file:changed)
```

2. Replace the line `import { validateFilePath, validateOpenPath } from '../utils/pathValidation';` with these imports, and move them up so they sit with the other relative imports above `const logger`:

```ts
import { checkViewableMany, readTextFile, resolveViewerPath } from '../utils/fileViewer';
import { FileViewWatchRegistry } from '../utils/fileViewWatcher';
import { validateFilePath, validateOpenPath } from '../utils/pathValidation';
```

Add `FileViewability, ReadTextFileResult` to the `import type { AgentConfig } from '@shared/types/api';` line.

3. Below `const logger = ...`, add:

```ts
// Channel constants (mirrored from preload/constants/ipcChannels.ts to respect
// module boundaries; main process cannot import from preload).
const FILE_CHECK_VIEWABLE = 'file:check-viewable';
const FILE_READ_TEXT = 'file:read-text';
const FILE_WATCH = 'file:watch';
const FILE_UNWATCH = 'file:unwatch';
const FILE_CHANGED = 'file:changed';

/** Watchers for files open in the viewer pane */
const fileViewWatchers = new FileViewWatchRegistry();

/** Per watch id: removes its 'destroyed' listener from the window, so unwatch leaves nothing behind */
const fileWatchCleanups = new Map<string, () => void>();

function stopFileWatch(id: string): void {
  fileWatchCleanups.get(id)?.();
  fileWatchCleanups.delete(id);
  fileViewWatchers.unwatch(id);
}

function toProjectRoot(projectRoot: unknown): string | null {
  return typeof projectRoot === 'string' && projectRoot ? projectRoot : null;
}
```

4. In `registerUtilityHandlers`, before the `logger.info` line:

```ts
  ipcMain.handle(FILE_CHECK_VIEWABLE, handleFileCheckViewable);
  ipcMain.handle(FILE_READ_TEXT, handleFileReadText);
  ipcMain.handle(FILE_WATCH, handleFileWatch);
  ipcMain.handle(FILE_UNWATCH, handleFileUnwatch);
```

In `removeUtilityHandlers`, before the `logger.info` line:

```ts
  ipcMain.removeHandler(FILE_CHECK_VIEWABLE);
  ipcMain.removeHandler(FILE_READ_TEXT);
  ipcMain.removeHandler(FILE_WATCH);
  ipcMain.removeHandler(FILE_UNWATCH);
  for (const cleanup of fileWatchCleanups.values()) cleanup();
  fileWatchCleanups.clear();
  fileViewWatchers.unwatchAll();
```

5. At the end of the file:

```ts
// =============================================================================
// File viewer handlers
// =============================================================================

/**
 * Handler for 'file:check-viewable'.
 * Answers which paths the file viewer can show. Refused paths are never linked.
 */
async function handleFileCheckViewable(
  _event: IpcMainInvokeEvent,
  paths: unknown,
  projectRoot: unknown
): Promise<Record<string, FileViewability>> {
  try {
    if (!Array.isArray(paths)) return {};
    const strings = paths.filter((p): p is string => typeof p === 'string');
    return await checkViewableMany(strings, toProjectRoot(projectRoot));
  } catch (error) {
    logger.error('Error in file:check-viewable:', error);
    return {};
  }
}

/**
 * Handler for 'file:read-text'.
 * Reads a viewable file. Validation is repeated: the file may have changed since the check.
 */
async function handleFileReadText(
  _event: IpcMainInvokeEvent,
  filePath: unknown,
  projectRoot: unknown
): Promise<ReadTextFileResult> {
  try {
    if (typeof filePath !== 'string') return { ok: false, reason: 'denied' };
    return await readTextFile(filePath, toProjectRoot(projectRoot));
  } catch (error) {
    logger.error(`Error in file:read-text for ${String(filePath)}:`, error);
    return { ok: false, reason: 'missing' };
  }
}

/**
 * Handler for 'file:watch'.
 * Watches one open file and sends file:changed to the window that asked.
 */
function handleFileWatch(
  event: IpcMainInvokeEvent,
  filePath: unknown,
  projectRoot: unknown
): string | null {
  try {
    if (typeof filePath !== 'string') return null;
    const root = toProjectRoot(projectRoot);
    const absolute = resolveViewerPath(filePath, root);
    if (!absolute) return null;
    const validation = validateFilePath(absolute, root);
    if (!validation.valid || !validation.normalizedPath) return null;

    const safePath = validation.normalizedPath;
    const sender = event.sender;
    const id = fileViewWatchers.watch(safePath, () => {
      if (!sender.isDestroyed()) sender.send(FILE_CHANGED, { id, path: safePath });
    });
    if (id) {
      const onDestroyed = (): void => stopFileWatch(id);
      sender.once('destroyed', onDestroyed);
      fileWatchCleanups.set(id, () => sender.removeListener('destroyed', onDestroyed));
    }
    return id;
  } catch (error) {
    logger.error(`Error in file:watch for ${String(filePath)}:`, error);
    return null;
  }
}

/** Handler for 'file:unwatch'. */
function handleFileUnwatch(_event: IpcMainInvokeEvent, id: unknown): void {
  try {
    if (typeof id === 'string') stopFileWatch(id);
  } catch (error) {
    logger.error('Error in file:unwatch:', error);
  }
}
```

6. In `src/main/ipc/CLAUDE.md`, change the `utility.ts` line in the file tree to:

```
├── utility.ts           # Shell operations, file reading, file viewer (check, read, watch)
```

- [ ] **Step 5: Typecheck and run the main tests**

Run: `corepack pnpm typecheck && corepack pnpm vitest run test/main`
Expected: no type errors. All main tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/shared/types/api.ts src/preload/constants/ipcChannels.ts src/preload/index.ts src/main/ipc/utility.ts src/main/ipc/CLAUDE.md
git commit -m "feat: IPC for checking, reading and watching viewer files

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Find file paths in text

**Files:**
- Create: `src/renderer/utils/filePathLinks.ts`
- Test: `test/renderer/utils/filePathLinks.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  ```ts
  export interface FilePathCandidate {
    raw: string;      // as written, including any :LINE or :LINE:COL suffix
    path: string;     // without the suffix
    line?: number;
    column?: number;
    start: number;    // offset of raw in the source text
    end: number;
  }
  export function extractFilePathCandidates(text: string): FilePathCandidate[];
  export function parseWholePathCandidate(text: string, options?: { allowBareFileName?: boolean }): FilePathCandidate | null;
  export function resolveCandidatePath(candidatePath: string, cwd: string | null): string | null;
  ```

Rules:
- Absolute paths (`/...`) need two or more segments or a file extension. This skips slash commands like `/clear`.
- Home paths (`~/...`) are always candidates.
- Relative paths need a `/` and an extension. With `allowBareFileName` (used for markdown link hrefs), a bare `spec.md` is allowed.
- Tokens split on whitespace, so paths with spaces are never joined.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/utils/filePathLinks.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import {
  extractFilePathCandidates,
  parseWholePathCandidate,
  resolveCandidatePath,
} from '../../../src/renderer/utils/filePathLinks';

const paths = (text: string): string[] => extractFilePathCandidates(text).map((c) => c.path);

describe('extractFilePathCandidates', () => {
  it('finds the scratchpad path in prose and drops the sentence period', () => {
    const text =
      'The draft rewrite of #3998 is in /private/tmp/claude-501/s/999746773624/scratchpad/epic-3998-rewrite.md. I haven\'t posted it.';
    const [candidate] = extractFilePathCandidates(text);
    expect(candidate.path).toBe(
      '/private/tmp/claude-501/s/999746773624/scratchpad/epic-3998-rewrite.md'
    );
    expect(text.slice(candidate.start, candidate.end)).toBe(candidate.raw);
  });

  it('finds home and relative paths', () => {
    expect(paths('see ~/notes/todo.md and docs/x.md')).toEqual(['~/notes/todo.md', 'docs/x.md']);
  });

  it('skips slash words that are not files', () => {
    expect(paths('run /clear, use and/or, on 12/11/2026')).toEqual([]);
  });

  it('keeps :line and :line:col as the target', () => {
    const [a, b] = extractFilePathCandidates('at src/foo.ts:42 and src/bar.ts:7:3.');
    expect(a).toMatchObject({ path: 'src/foo.ts', line: 42, raw: 'src/foo.ts:42' });
    expect(b).toMatchObject({ path: 'src/bar.ts', line: 7, column: 3, raw: 'src/bar.ts:7:3' });
  });

  it('drops surrounding punctuation', () => {
    const text = '(see src/a.ts), "docs/b.md"; [c/d.md]';
    const found = extractFilePathCandidates(text);
    expect(found.map((c) => c.raw)).toEqual(['src/a.ts', 'docs/b.md', 'c/d.md']);
    for (const c of found) expect(text.slice(c.start, c.end)).toBe(c.raw);
  });

  it('never matches URLs', () => {
    expect(
      paths('https://example.com/a/b.md file:///tmp/claude-1/x.md mailto:a@b.co http://x.io:8080')
    ).toEqual([]);
  });

  it('does not join a path across a space', () => {
    expect(paths('open /Users/me/My Docs/x.md now')).not.toContain('/Users/me/My Docs/x.md');
  });
});

describe('parseWholePathCandidate', () => {
  it('accepts text that is entirely a path', () => {
    expect(parseWholePathCandidate('src/foo.ts:10')).toMatchObject({ path: 'src/foo.ts', line: 10 });
  });

  it('refuses commands, URLs and bare names by default', () => {
    expect(parseWholePathCandidate('npm run build')).toBeNull();
    expect(parseWholePathCandidate('https://x.com/a.md')).toBeNull();
    expect(parseWholePathCandidate('spec.md')).toBeNull();
  });

  it('accepts a bare file name when allowed', () => {
    expect(parseWholePathCandidate('spec.md', { allowBareFileName: true })).toMatchObject({
      path: 'spec.md',
    });
  });
});

describe('resolveCandidatePath', () => {
  it('keeps absolute and home paths', () => {
    expect(resolveCandidatePath('/a/b.md', '/p')).toBe('/a/b.md');
    expect(resolveCandidatePath('~/b.md', null)).toBe('~/b.md');
  });

  it('joins relative paths to the session folder', () => {
    expect(resolveCandidatePath('docs/x.md', '/p/q')).toBe('/p/q/docs/x.md');
    expect(resolveCandidatePath('./x.md', '/p/q/')).toBe('/p/q/x.md');
    expect(resolveCandidatePath('../x.md', '/p/q')).toBe('/p/x.md');
  });

  it('returns null for a relative path with no folder', () => {
    expect(resolveCandidatePath('docs/x.md', null)).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/utils/filePathLinks.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/renderer/utils/filePathLinks".

- [ ] **Step 3: Implement**

Create `src/renderer/utils/filePathLinks.ts`:

```ts
/**
 * Finds file paths in Claude's prose so they can link to the file viewer pane.
 *
 * Pure string logic. Whether a path is really viewable is decided later by
 * the main process, so false positives here only cost one cheap check.
 */

export interface FilePathCandidate {
  /** Text as written, including any :LINE or :LINE:COL suffix */
  raw: string;
  /** The path without the line suffix */
  path: string;
  line?: number;
  column?: number;
  /** Offset of raw in the source text */
  start: number;
  end: number;
}

interface ParseOptions {
  /** Allow a relative path with no folder, like `spec.md` (markdown link hrefs) */
  allowBareFileName?: boolean;
}

const LEADING_PUNCTUATION = /^[([{<"'`]+/;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>"'`]+$/;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const LINE_SUFFIX = /^(.+?):(\d+)(?::(\d+))?$/;
const SEGMENT = String.raw`[\w.@%+-]+`;
const ABSOLUTE_PATH = new RegExp(String.raw`^~?/${SEGMENT}(?:/${SEGMENT})*$`);
const RELATIVE_PATH = new RegExp(String.raw`^${SEGMENT}(?:/${SEGMENT})+$`);
const BARE_OR_RELATIVE_PATH = new RegExp(String.raw`^${SEGMENT}(?:/${SEGMENT})*$`);
const FILE_EXTENSION = /\.[A-Za-z0-9]{1,10}$/;

type Parsed = Pick<FilePathCandidate, 'path' | 'line' | 'column'>;

function classify(token: string, options: ParseOptions = {}): Parsed | null {
  const suffix = LINE_SUFFIX.exec(token);
  const path = suffix ? suffix[1] : token;
  const line = suffix ? Number(suffix[2]) : undefined;
  const column = suffix?.[3] ? Number(suffix[3]) : undefined;

  if (URL_SCHEME.test(path)) return null;

  if (path.startsWith('/') || path.startsWith('~/')) {
    if (!ABSOLUTE_PATH.test(path)) return null;
    const segments = path.split('/').filter(Boolean).length;
    if (!path.startsWith('~/') && segments < 2 && !FILE_EXTENSION.test(path)) return null;
    return { path, line, column };
  }

  const pattern = options.allowBareFileName ? BARE_OR_RELATIVE_PATH : RELATIVE_PATH;
  if (!pattern.test(path) || !FILE_EXTENSION.test(path)) return null;
  return { path, line, column };
}

/** Every path-like token in a run of prose, in order */
export function extractFilePathCandidates(text: string): FilePathCandidate[] {
  const results: FilePathCandidate[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    const token = match[0];
    const lead = LEADING_PUNCTUATION.exec(token)?.[0].length ?? 0;
    const body = token.slice(lead).replace(TRAILING_PUNCTUATION, '');
    if (!body) continue;
    const parsed = classify(body);
    if (!parsed) continue;
    const start = (match.index ?? 0) + lead;
    results.push({ raw: body, ...parsed, start, end: start + body.length });
  }
  return results;
}

/** The candidate when the whole text is one path (inline code, link hrefs), else null */
export function parseWholePathCandidate(
  text: string,
  options: ParseOptions = {}
): FilePathCandidate | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const parsed = classify(trimmed, options);
  return parsed ? { raw: trimmed, ...parsed, start: 0, end: trimmed.length } : null;
}

function joinPath(base: string, relative: string): string {
  const parts = base.replace(/\/+$/, '').split('/');
  for (const segment of relative.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > 1) parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join('/') || '/';
}

/**
 * Absolute and ~ paths are kept (main expands ~). Relative paths join the
 * session folder. Returns null for a relative path with no folder.
 */
export function resolveCandidatePath(candidatePath: string, cwd: string | null): string | null {
  if (candidatePath.startsWith('/') || candidatePath.startsWith('~/')) return candidatePath;
  if (!cwd) return null;
  return joinPath(cwd, candidatePath);
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/renderer/utils/filePathLinks.test.ts`
Expected: PASS, all tests.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/utils/filePathLinks.ts test/renderer/utils/filePathLinks.test.ts
git commit -m "feat: find file paths in Claude's prose

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: remark plugin that marks paths in prose

**Files:**
- Create: `src/renderer/utils/remarkFilePathLinks.ts`
- Test: `test/renderer/utils/remarkFilePathLinks.test.ts`

**Interfaces:**
- Consumes: `extractFilePathCandidates` (Task 5).
- Produces:
  ```ts
  export const FILE_PATH_PROPERTY = 'dataFilePath';  // hast property name (data-file-path)
  export const FILE_LINE_PROPERTY = 'dataFileLine';  // hast property name (data-file-line)
  export function remarkFilePathLinks(): (tree: Root) => void;
  ```
  Each path in a `text` node becomes an mdast `link` whose `url` is the path, whose only child is the raw text, and whose `data.hProperties` has `dataFilePath` (and `dataFileLine` when there is a line). Text inside `link`, `linkReference`, `code`, `inlineCode`, `html` and `definition` nodes is left alone.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/utils/remarkFilePathLinks.test.ts`:

```ts
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';

import { remarkFilePathLinks } from '../../../src/renderer/utils/remarkFilePathLinks';

import type { Link, Paragraph, Root } from 'mdast';

function transform(markdown: string): Root {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkFilePathLinks);
  return processor.runSync(processor.parse(markdown)) as Root;
}

function firstParagraph(markdown: string): Paragraph {
  return transform(markdown).children[0] as Paragraph;
}

function plainText(node: { type: string; value?: string; children?: unknown[] }): string {
  if (typeof node.value === 'string') return node.value;
  return (node.children ?? []).map((c) => plainText(c as typeof node)).join('');
}

describe('remarkFilePathLinks', () => {
  it('wraps a prose path in a marked link and keeps the text around it', () => {
    const p = firstParagraph('The draft is in /tmp/claude-1/x.md. Done.');
    const link = p.children.find((c) => c.type === 'link') as Link;
    expect(link.url).toBe('/tmp/claude-1/x.md');
    expect(link.data?.hProperties).toEqual({ dataFilePath: '/tmp/claude-1/x.md' });
    expect(plainText(p)).toBe('The draft is in /tmp/claude-1/x.md. Done.');
  });

  it('records the line', () => {
    const p = firstParagraph('see src/a.ts:12');
    const link = p.children.find((c) => c.type === 'link') as Link;
    expect(link.data?.hProperties).toEqual({ dataFilePath: 'src/a.ts', dataFileLine: 12 });
    expect(plainText(link)).toBe('src/a.ts:12');
  });

  it('marks paths inside emphasis and list items', () => {
    const root = transform('- **docs/a.md**');
    expect(JSON.stringify(root)).toContain('"dataFilePath":"docs/a.md"');
  });

  it('leaves author links, inline code and code blocks alone', () => {
    const root = transform('[docs/a.md](docs/a.md) `src/b.ts`\n\n```\nsrc/c.ts\n```');
    expect(JSON.stringify(root)).not.toContain('dataFilePath');
  });

  it('leaves URLs to remark-gfm', () => {
    const root = transform('see https://example.com/a/b.md');
    expect(JSON.stringify(root)).not.toContain('dataFilePath');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/utils/remarkFilePathLinks.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/renderer/utils/remarkFilePathLinks".

- [ ] **Step 3: Implement**

Create `src/renderer/utils/remarkFilePathLinks.ts`:

```ts
/**
 * remark plugin: marks file paths in prose for the file viewer.
 *
 * Each path in a text node becomes a link node carrying data-file-path (and
 * data-file-line). The markdown `a` renderer from withFilePathLinks turns it
 * into a FilePathLink, which shows plain text until the file is confirmed
 * viewable. Text already inside links and code is left alone; inline code
 * that is a path is handled by the `code` renderer instead.
 */

import { extractFilePathCandidates } from './filePathLinks';

import type { Link, Parent, PhrasingContent, Root, RootContent, Text } from 'mdast';

/** hast property names (rendered as data-file-path / data-file-line) */
export const FILE_PATH_PROPERTY = 'dataFilePath';
export const FILE_LINE_PROPERTY = 'dataFileLine';

const SKIP_TYPES = new Set(['link', 'linkReference', 'code', 'inlineCode', 'html', 'definition']);

function splitText(node: Text): PhrasingContent[] | null {
  const candidates = extractFilePathCandidates(node.value);
  if (candidates.length === 0) return null;

  const parts: PhrasingContent[] = [];
  let cursor = 0;
  for (const candidate of candidates) {
    if (candidate.start > cursor) {
      parts.push({ type: 'text', value: node.value.slice(cursor, candidate.start) });
    }
    const link: Link = {
      type: 'link',
      url: candidate.path,
      children: [{ type: 'text', value: candidate.raw }],
      data: {
        hProperties: {
          [FILE_PATH_PROPERTY]: candidate.path,
          ...(candidate.line !== undefined ? { [FILE_LINE_PROPERTY]: candidate.line } : {}),
        },
      },
    };
    parts.push(link);
    cursor = candidate.end;
  }
  if (cursor < node.value.length) parts.push({ type: 'text', value: node.value.slice(cursor) });
  return parts;
}

function walk(node: Root | RootContent): void {
  if (!('children' in node) || SKIP_TYPES.has(node.type)) return;
  const parent = node as Parent;
  const next: RootContent[] = [];
  let changed = false;

  for (const child of parent.children) {
    if (child.type === 'text') {
      const parts = splitText(child);
      if (parts) {
        next.push(...parts);
        changed = true;
        continue;
      }
    } else {
      walk(child);
    }
    next.push(child);
  }

  if (changed) parent.children = next as Parent['children'];
}

export function remarkFilePathLinks(): (tree: Root) => void {
  return (tree) => {
    walk(tree);
  };
}
```

`data.hProperties` is typed by `mdast-util-to-hast`'s augmentation of mdast `Data`, and that package is a direct dependency. If `tsc` reports `hProperties` as unknown, add `import type {} from 'mdast-util-to-hast';` at the top to load the augmentation.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/renderer/utils/remarkFilePathLinks.test.ts`
Expected: PASS, all 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/utils/remarkFilePathLinks.ts test/renderer/utils/remarkFilePathLinks.test.ts
git commit -m "feat: remark plugin that marks file paths in prose

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Open-file state per tab in uiSlice

**Files:**
- Modify: `src/renderer/store/slices/uiSlice.ts`
- Modify: `src/renderer/store/slices/tabUISlice.ts` (`cleanupTabUIState`, around line 143)
- Modify: `src/renderer/store/utils/stateResetHelpers.ts` (`getFullResetState`)
- Test: `test/renderer/store/uiSlice.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces (exported from `uiSlice.ts`):
  ```ts
  export const FILE_SECTION_KEY = 'file';
  export type FilePaneView = 'rendered' | 'raw';
  export interface OpenFileInPane { path: string; line?: number; view: FilePaneView }
  // UISlice state and actions:
  openFilesByTab: Record<string, OpenFileInPane>;
  openFileInPane: (tabId: string, file: { path: string; line?: number }) => void;
  closeFilePane: (tabId: string) => void;
  setFilePaneView: (tabId: string, view: FilePaneView) => void;
  ```
  `openFileInPane` shows the right panel and unfolds the File section in the same update. Opening the same path again keeps the current view and updates the line. Opening a different path resets the view to `rendered`.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/store/uiSlice.test.ts`:

```ts
/**
 * UI slice tests: the file viewer pane's per-tab state.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { FILE_SECTION_KEY } from '../../../src/renderer/store/slices/uiSlice';
import { getFullResetState } from '../../../src/renderer/store/utils/stateResetHelpers';
import { installMockElectronAPI } from '../../mocks/electronAPI';

import { createTestStore, type TestStore } from './storeTestUtils';

describe('uiSlice file pane', () => {
  let store: TestStore;

  beforeEach(() => {
    installMockElectronAPI();
    store = createTestStore();
  });

  it('opens a file, shows the panel and unfolds the File section', () => {
    store.setState({
      rightPanelCollapsed: true,
      rightPanelCollapsedSections: { [FILE_SECTION_KEY]: true, terminal: true },
    });

    store.getState().openFileInPane('tab-1', { path: '/p/a.md', line: 3 });

    const state = store.getState();
    expect(state.openFilesByTab['tab-1']).toEqual({ path: '/p/a.md', line: 3, view: 'rendered' });
    expect(state.rightPanelCollapsed).toBe(false);
    expect(state.rightPanelCollapsedSections).toEqual({ terminal: true });
  });

  it('replaces the open file and resets the view for a new path', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().setFilePaneView('tab-1', 'raw');
    store.getState().openFileInPane('tab-1', { path: '/p/b.md' });
    expect(store.getState().openFilesByTab['tab-1']).toEqual({ path: '/p/b.md', view: 'rendered' });
  });

  it('keeps the view and updates the line for the same path', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().setFilePaneView('tab-1', 'raw');
    store.getState().openFileInPane('tab-1', { path: '/p/a.md', line: 9 });
    expect(store.getState().openFilesByTab['tab-1']).toEqual({
      path: '/p/a.md',
      line: 9,
      view: 'raw',
    });
  });

  it('keeps tabs separate', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().openFileInPane('tab-2', { path: '/p/b.md' });
    expect(store.getState().openFilesByTab['tab-1'].path).toBe('/p/a.md');
    expect(store.getState().openFilesByTab['tab-2'].path).toBe('/p/b.md');
  });

  it('ignores a view change for a tab with no open file', () => {
    store.getState().setFilePaneView('tab-1', 'raw');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('closes the file', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().closeFilePane('tab-1');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('clears the file when the tab UI state is cleaned up, even with no tab UI state', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    expect(store.getState().tabUIStates.has('tab-1')).toBe(false);
    store.getState().cleanupTabUIState('tab-1');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('full reset clears every open file', () => {
    expect(getFullResetState().openFilesByTab).toEqual({});
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/store/uiSlice.test.ts`
Expected: FAIL. `FILE_SECTION_KEY` is undefined and `openFileInPane` is not a function.

- [ ] **Step 3: Implement the slice**

In `src/renderer/store/slices/uiSlice.ts`:

1. Change the header comment to `UI slice - manages command palette, sidebar, right panel, and file viewer state.`
2. Below `pluginSectionKey`, add:

```ts
/** Section key for the file viewer in the right panel */
export const FILE_SECTION_KEY = 'file';

export type FilePaneView = 'rendered' | 'raw';

/** The file a session tab has open in the right panel */
export interface OpenFileInPane {
  /** Absolute path, confirmed viewable by the main process */
  path: string;
  /** 1-based line to scroll to and highlight */
  line?: number;
  /** Markdown only: formatted or source */
  view: FilePaneView;
}
```

3. In `interface UISlice`, add to State:

```ts
  /** Open file per session tab, shown in the right panel's File section */
  openFilesByTab: Record<string, OpenFileInPane>;
```

and to Actions:

```ts
  /** Open a file in the tab's File section; replaces any open file and reveals the section */
  openFileInPane: (tabId: string, file: { path: string; line?: number }) => void;
  closeFilePane: (tabId: string) => void;
  setFilePaneView: (tabId: string, view: FilePaneView) => void;
```

4. In `createUISlice`, add `openFilesByTab: {},` to the initial state, and these actions after `revealRightPanelSections`:

```ts
  openFileInPane: (tabId, file) => {
    set((state) => {
      const previous = state.openFilesByTab[tabId];
      const view = previous?.path === file.path ? previous.view : 'rendered';
      const sections = { ...state.rightPanelCollapsedSections };
      delete sections[FILE_SECTION_KEY];
      return {
        openFilesByTab: {
          ...state.openFilesByTab,
          [tabId]: { path: file.path, ...(file.line !== undefined ? { line: file.line } : {}), view },
        },
        rightPanelCollapsed: false,
        rightPanelCollapsedSections: sections,
      };
    });
  },

  closeFilePane: (tabId) => {
    set((state) => {
      if (!(tabId in state.openFilesByTab)) return state;
      const next = { ...state.openFilesByTab };
      delete next[tabId];
      return { openFilesByTab: next };
    });
  },

  setFilePaneView: (tabId, view) => {
    set((state) => {
      const current = state.openFilesByTab[tabId];
      if (!current) return state;
      return { openFilesByTab: { ...state.openFilesByTab, [tabId]: { ...current, view } } };
    });
  },
```

- [ ] **Step 4: Clear on tab cleanup and full reset**

In `src/renderer/store/slices/tabUISlice.ts`, `cleanupTabUIState` starts with `const state = get();` followed by an early return. Insert one line between them, so every tab close path (`closeTab`, `closeOtherTabs`, `closeAllTabs`, `closePane` and the others) clears the file even when the tab has no UI state:

```ts
  cleanupTabUIState: (tabId: string) => {
    const state = get();
    state.closeFilePane(tabId);
    if (!state.tabUIStates.has(tabId)) return;
```

In `src/renderer/store/utils/stateResetHelpers.ts`, add to the object returned by `getFullResetState()`:

```ts
    openFilesByTab: {},
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/renderer/store`
Expected: PASS, including the existing tabSlice, tabUISlice and paneSlice tests.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/store/slices/uiSlice.ts src/renderer/store/slices/tabUISlice.ts src/renderer/store/utils/stateResetHelpers.ts test/renderer/store/uiSlice.test.ts
git commit -m "feat: per-tab open file state for the file viewer pane

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Batched, cached viewability checks

**Files:**
- Create: `src/renderer/utils/fileViewability.ts`
- Create: `src/renderer/hooks/useFileViewability.ts`
- Test: `test/renderer/utils/fileViewability.test.ts`

**Interfaces:**
- Consumes: `FileViewability` and `FileViewerAPI.checkViewable` (Task 4).
- Produces:
  ```ts
  // src/renderer/utils/fileViewability.ts
  export const NEGATIVE_TTL_MS = 10_000;
  export type CheckViewableFn = (paths: string[], projectRoot: string | null) => Promise<Record<string, FileViewability>>;
  export interface ViewabilityChecker {
    check: (path: string, projectRoot: string | null) => Promise<FileViewability>;
    peek: (path: string, projectRoot: string | null) => FileViewability | undefined;
  }
  export function createViewabilityChecker(checkViewable: CheckViewableFn, now?: () => number): ViewabilityChecker;

  // src/renderer/hooks/useFileViewability.ts
  export function useFileViewability(path: string | null, projectRoot: string | null): FileViewability | undefined;
  ```

All checks requested in one tick go out as one IPC call per project root. Answers live in a module-level cache, not component state. With search active, both markdown factories rebuild their components on every render, which remounts the links, and the cache keeps that from re-asking main. Viewable answers are kept. Refusals are re-checked after 10 s, in case the file is created later.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/utils/fileViewability.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';

import {
  createViewabilityChecker,
  NEGATIVE_TTL_MS,
} from '../../../src/renderer/utils/fileViewability';

import type { FileViewability } from '../../../src/shared/types/api';

const yes = (path: string): FileViewability => ({ viewable: true, resolvedPath: path, kind: 'text' });

describe('createViewabilityChecker', () => {
  it('sends paths asked for in the same tick as one call', async () => {
    const check = vi.fn(async (paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, yes(p)]))
    );
    const checker = createViewabilityChecker(check);

    const [a, b] = await Promise.all([checker.check('/a.md', '/p'), checker.check('/b.md', '/p')]);

    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith(['/a.md', '/b.md'], '/p');
    expect(a.viewable && b.viewable).toBe(true);
  });

  it('sends one call per project root', async () => {
    const check = vi.fn(async (paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, yes(p)]))
    );
    const checker = createViewabilityChecker(check);
    await Promise.all([checker.check('/a.md', '/p'), checker.check('/a.md', '/q')]);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('caches a viewable answer', async () => {
    const check = vi.fn(async (paths: string[]) =>
      Object.fromEntries(paths.map((p) => [p, yes(p)]))
    );
    const checker = createViewabilityChecker(check);
    expect(checker.peek('/a.md', '/p')).toBeUndefined();
    await checker.check('/a.md', '/p');
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(1);
    expect(checker.peek('/a.md', '/p')).toEqual(yes('/a.md'));
  });

  it('re-checks a refusal after the negative TTL', async () => {
    let time = 0;
    const check = vi.fn(async () => ({}));
    const checker = createViewabilityChecker(check, () => time);

    expect(await checker.check('/a.md', '/p')).toEqual({ viewable: false });
    time = NEGATIVE_TTL_MS - 1;
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(1);

    time = NEGATIVE_TTL_MS + 1;
    expect(checker.peek('/a.md', '/p')).toBeUndefined();
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('treats a failed call as not viewable', async () => {
    const checker = createViewabilityChecker(() => Promise.reject(new Error('ipc down')));
    expect(await checker.check('/a.md', '/p')).toEqual({ viewable: false });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/utils/fileViewability.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/renderer/utils/fileViewability".

- [ ] **Step 3: Implement the checker**

Create `src/renderer/utils/fileViewability.ts`:

```ts
/**
 * Asks the main process which mentioned paths the file viewer can show.
 *
 * Paths asked for in the same tick go out as one call per project root, and
 * answers are cached so links do not re-ask on every render. Viewable answers
 * are kept; refusals are re-checked after NEGATIVE_TTL_MS in case the file
 * appears later.
 */

import type { FileViewability } from '@shared/types/api';

/** How long a refusal is trusted */
export const NEGATIVE_TTL_MS = 10_000;

export type CheckViewableFn = (
  paths: string[],
  projectRoot: string | null
) => Promise<Record<string, FileViewability>>;

export interface ViewabilityChecker {
  check: (path: string, projectRoot: string | null) => Promise<FileViewability>;
  /** Cached answer, or undefined when unknown, pending or stale */
  peek: (path: string, projectRoot: string | null) => FileViewability | undefined;
}

interface CacheEntry {
  promise: Promise<FileViewability>;
  result?: FileViewability;
  checkedAt?: number;
}

interface Batch {
  projectRoot: string | null;
  resolvers: Map<string, (result: FileViewability) => void>;
}

const NOT_VIEWABLE: FileViewability = { viewable: false };

export function createViewabilityChecker(
  checkViewable: CheckViewableFn,
  now: () => number = Date.now
): ViewabilityChecker {
  const cache = new Map<string, CacheEntry>();
  const batches = new Map<string, Batch>();
  let flushScheduled = false;

  const keyOf = (path: string, projectRoot: string | null): string =>
    `${projectRoot ?? ''}\u0000${path}`;

  const isFresh = (entry: CacheEntry): boolean =>
    entry.result === undefined ||
    entry.result.viewable ||
    now() - (entry.checkedAt ?? 0) < NEGATIVE_TTL_MS;

  const flush = (): void => {
    flushScheduled = false;
    const pending = [...batches.values()];
    batches.clear();
    for (const { projectRoot, resolvers } of pending) {
      void checkViewable([...resolvers.keys()], projectRoot)
        .catch((): Record<string, FileViewability> => ({}))
        .then((results) => {
          for (const [path, resolve] of resolvers) resolve(results[path] ?? NOT_VIEWABLE);
        });
    }
  };

  const check = (path: string, projectRoot: string | null): Promise<FileViewability> => {
    const key = keyOf(path, projectRoot);
    const existing = cache.get(key);
    if (existing && isFresh(existing)) return existing.promise;

    const entry = {} as CacheEntry;
    entry.promise = new Promise<FileViewability>((resolve) => {
      const rootKey = projectRoot ?? '';
      let batch = batches.get(rootKey);
      if (!batch) {
        batch = { projectRoot, resolvers: new Map() };
        batches.set(rootKey, batch);
      }
      batch.resolvers.set(path, (result) => {
        entry.result = result;
        entry.checkedAt = now();
        resolve(result);
      });
    });
    cache.set(key, entry);

    if (!flushScheduled) {
      flushScheduled = true;
      queueMicrotask(flush);
    }
    return entry.promise;
  };

  const peek = (path: string, projectRoot: string | null): FileViewability | undefined => {
    const entry = cache.get(keyOf(path, projectRoot));
    return entry && isFresh(entry) ? entry.result : undefined;
  };

  return { check, peek };
}
```

- [ ] **Step 4: Implement the hook**

Create `src/renderer/hooks/useFileViewability.ts`:

```ts
/**
 * Whether a path can be shown in the file viewer, via one shared checker.
 * Returns undefined while unknown, and always in browser mode (no fileViewer API).
 */

import { useEffect, useState } from 'react';

import { api } from '@renderer/api';
import { createViewabilityChecker, type ViewabilityChecker } from '@renderer/utils/fileViewability';

import type { FileViewability } from '@shared/types/api';

let sharedChecker: ViewabilityChecker | null = null;

function getChecker(): ViewabilityChecker | null {
  const fileViewer = api.fileViewer;
  if (!fileViewer) return null;
  sharedChecker ??= createViewabilityChecker((paths, root) =>
    fileViewer.checkViewable(paths, root)
  );
  return sharedChecker;
}

export function useFileViewability(
  path: string | null,
  projectRoot: string | null
): FileViewability | undefined {
  const [result, setResult] = useState<FileViewability | undefined>(() =>
    path ? getChecker()?.peek(path, projectRoot) : undefined
  );

  useEffect(() => {
    const checker = path ? getChecker() : null;
    if (!path || !checker) {
      setResult(undefined);
      return;
    }
    // Always reset, so a link whose path changed never keeps the old answer
    const cached = checker.peek(path, projectRoot);
    setResult(cached);
    if (cached) return;
    let cancelled = false;
    void checker.check(path, projectRoot).then((answer) => {
      if (!cancelled) setResult(answer);
    });
    return () => {
      cancelled = true;
    };
  }, [path, projectRoot]);

  return result;
}
```

- [ ] **Step 5: Run the tests and typecheck**

Run: `corepack pnpm vitest run test/renderer/utils/fileViewability.test.ts && corepack pnpm typecheck`
Expected: PASS, all 5 tests. No type errors.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/utils/fileViewability.ts src/renderer/hooks/useFileViewability.ts test/renderer/utils/fileViewability.test.ts
git commit -m "feat: batched, cached viewability checks for file links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: File links in assistant text

**Files:**
- Create: `src/renderer/components/chat/FilePathLink.tsx`
- Create: `src/renderer/components/chat/filePathLinkComponents.tsx`
- Modify: `src/renderer/components/chat/LastOutputDisplay.tsx` (around lines 55-84)
- Modify: `src/renderer/components/chat/viewers/MarkdownViewer.tsx` (props, around lines 296-372)
- Modify: `src/renderer/components/chat/items/TextItem.tsx:54`
- Test: `test/renderer/components/filePathLinkComponents.test.ts`

**Interfaces:**
- Consumes: `parseWholePathCandidate`, `resolveCandidatePath` (Task 5); `remarkFilePathLinks`, `FILE_PATH_PROPERTY`, `FILE_LINE_PROPERTY` (Task 6); `openFileInPane` (Task 7); `useFileViewability` (Task 8); `useTabIdOptional` from `@renderer/contexts/useTabUIContext`; `selectTabCwd` from `@renderer/utils/sessionCwd`.
- Produces:
  ```ts
  // FilePathLink.tsx
  export const FilePathLink: (props: {
    path: string; line?: number;
    renderFallback?: (children: React.ReactNode) => React.ReactNode;
    children: React.ReactNode;
  }) => React.JSX.Element;
  // filePathLinkComponents.tsx
  export function withFilePathLinks(base: Components): Components;
  // MarkdownViewer: new optional prop
  linkFilePaths?: boolean;
  ```

How it renders:
- A plugin-marked link (`node.properties.dataFilePath`) renders its children as plain text until the path is viewable. Without the plugin it would have been plain text, so the output is identical.
- Inline code that is entirely a path renders the base `code` element, wrapped in a link once viewable. The path is read from the hast `node`, not from `children`, because search highlighting replaces `children` with `<mark>` pieces.
- A markdown link with a scheme-less href renders the base `a` (today's behaviour) until viewable.
- Outside a tab (`useTabIdOptional()` returns null) or in a non-local context, nothing becomes a link.
- The link calls `openFileInPane(tabId, { path: resolvedPath, line })` with the link's own tab id.
- The link renders its `children`. Search highlighting clones elements and replaces `children`, so highlights inside a path keep working.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/components/filePathLinkComponents.test.ts`:

```ts
/**
 * File links in rendered markdown. Rendered to static HTML, so effects do not
 * run: without a mocked answer every path stays unconfirmed.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withFilePathLinks } from '../../../src/renderer/components/chat/filePathLinkComponents';
import { createMarkdownComponents } from '../../../src/renderer/components/chat/markdownComponents';
import { createSearchContext } from '../../../src/renderer/components/chat/searchHighlightUtils';
import { TabUIProvider } from '../../../src/renderer/contexts/TabUIContext';
import { useStore } from '../../../src/renderer/store';
import { remarkFilePathLinks } from '../../../src/renderer/utils/remarkFilePathLinks';

import type { FileViewability } from '../../../src/shared/types/api';
import type { Components } from 'react-markdown';

// The answer every FilePathLink gets; undefined means "not confirmed yet"
const viewability = vi.hoisted(() => ({ current: undefined as FileViewability | undefined }));
vi.mock('../../../src/renderer/hooks/useFileViewability', () => ({
  useFileViewability: () => viewability.current,
}));

const CONFIRMED: FileViewability = {
  viewable: true,
  resolvedPath: '/tmp/claude-1/x.md',
  kind: 'markdown',
};

function render(markdown: string, components: Components, linked: boolean, tabId?: string): string {
  const tree = React.createElement(
    ReactMarkdown,
    { remarkPlugins: linked ? [remarkGfm, remarkFilePathLinks] : [remarkGfm], components },
    markdown
  );
  return renderToStaticMarkup(
    tabId ? React.createElement(TabUIProvider, { tabId }, tree) : tree
  );
}

const CASES = [
  'The draft is in /private/tmp/claude-501/s/1/scratchpad/epic.md. I have not posted it.',
  'Edit `src/foo.ts:12` next.',
  'See [the spec](docs/spec.md) and [site](https://example.com).',
  '- **docs/a.md** and ~/notes/b.md',
];

describe('withFilePathLinks', () => {
  afterEach(() => {
    viewability.current = undefined;
  });

  it.each(CASES)('renders exactly as today while unconfirmed: %s', (markdown) => {
    const base = createMarkdownComponents(null);
    expect(render(markdown, withFilePathLinks(base), true, 'tab-1')).toBe(
      render(markdown, base, false, 'tab-1')
    );
  });

  it('keeps search highlights inside a path', () => {
    const markdown = 'The draft is in /tmp/claude-1/scratchpad/x.md now.';
    const matches = [
      { itemId: 'i', itemType: 'ai' as const, matchIndexInItem: 0, globalIndex: 0 },
    ];
    const ctx = createSearchContext('scratchpad', 'i', matches, 0);
    const html = render(markdown, withFilePathLinks(createMarkdownComponents(ctx)), true, 'tab-1');
    expect(html.match(/data-search-match-index="0"/g)).toHaveLength(1);
  });

  it('renders a link once the path is confirmed viewable', () => {
    viewability.current = CONFIRMED;
    useStore.setState({ activeContextId: 'local' });

    const html = render('See /tmp/claude-1/x.md.', withFilePathLinks(createMarkdownComponents(null)), true, 'tab-1');
    expect(html).toContain('<a href="/tmp/claude-1/x.md"');
    expect(html).toContain('>/tmp/claude-1/x.md</a>.');
  });

  it('never links outside a tab', () => {
    viewability.current = CONFIRMED;
    const html = render('See /tmp/claude-1/x.md.', withFilePathLinks(createMarkdownComponents(null)), true);
    expect(html).not.toContain('<a');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/components/filePathLinkComponents.test.ts`
Expected: FAIL with "Failed to resolve import ../../../src/renderer/components/chat/filePathLinkComponents".

- [ ] **Step 3: Implement FilePathLink**

Create `src/renderer/components/chat/FilePathLink.tsx`:

```tsx
/**
 * FilePathLink - A path in Claude's output that opens in the right panel's
 * File section. Renders its fallback (how the text looked before this
 * feature) until the main process confirms the file is viewable, and
 * whenever it is refused.
 */

import React from 'react';

import { useTabIdOptional } from '@renderer/contexts/useTabUIContext';
import { useFileViewability } from '@renderer/hooks/useFileViewability';
import { useStore } from '@renderer/store';
import { resolveCandidatePath } from '@renderer/utils/filePathLinks';
import { selectTabCwd } from '@renderer/utils/sessionCwd';

interface FilePathLinkProps {
  /** Path as written: absolute, ~/..., or relative to the session folder */
  path: string;
  /** 1-based target line */
  line?: number;
  /** How the content renders when it is not a link; defaults to the children as they are */
  renderFallback?: (children: React.ReactNode) => React.ReactNode;
  children: React.ReactNode;
}

export const FilePathLink = ({
  path,
  line,
  renderFallback,
  children,
}: Readonly<FilePathLinkProps>): React.JSX.Element => {
  const tabId = useTabIdOptional();
  const cwd = useStore((s) => selectTabCwd(s, tabId));
  const isLocal = useStore((s) => s.activeContextId === 'local');
  const openFileInPane = useStore((s) => s.openFileInPane);

  const resolved = tabId && isLocal ? resolveCandidatePath(path, cwd) : null;
  const viewability = useFileViewability(resolved, cwd);

  if (!tabId || !viewability?.viewable || !viewability.resolvedPath) {
    return <>{renderFallback ? renderFallback(children) : children}</>;
  }

  const target = viewability.resolvedPath;
  return (
    <a
      href={target}
      title={line ? `${target}:${line}` : target}
      className="cursor-pointer no-underline hover:underline"
      style={{ color: 'var(--prose-link)' }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openFileInPane(tabId, { path: target, line });
      }}
    >
      {children}
    </a>
  );
};
```

- [ ] **Step 4: Implement withFilePathLinks**

Create `src/renderer/components/chat/filePathLinkComponents.tsx`:

```tsx
/**
 * Adds file viewer links to a react-markdown component set:
 * - text marked by remarkFilePathLinks (paths in prose)
 * - inline code that is entirely a path
 * - markdown links whose href has no URL scheme
 * Web links and everything else render through the base components unchanged.
 */

import React from 'react';

import { parseWholePathCandidate } from '@renderer/utils/filePathLinks';
import { FILE_LINE_PROPERTY, FILE_PATH_PROPERTY } from '@renderer/utils/remarkFilePathLinks';

import { FilePathLink } from './FilePathLink';

import type { Components } from 'react-markdown';

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

interface HastLike {
  properties?: Record<string, unknown>;
  children?: { type: string; value?: string }[];
}

/** The text of an element whose only child is text, else null */
function soleText(node: HastLike | undefined): string | null {
  const only = node?.children?.length === 1 ? node.children[0] : undefined;
  return only?.type === 'text' && typeof only.value === 'string' ? only.value : null;
}

export function withFilePathLinks(base: Components): Components {
  const BaseAnchor = (base.a ?? 'a') as React.ElementType;
  const BaseCode = (base.code ?? 'code') as React.ElementType;

  return {
    ...base,

    a: (props) => {
      const node = props.node as HastLike | undefined;
      const markedPath = node?.properties?.[FILE_PATH_PROPERTY];
      if (typeof markedPath === 'string') {
        const markedLine = node?.properties?.[FILE_LINE_PROPERTY];
        return (
          <FilePathLink path={markedPath} line={typeof markedLine === 'number' ? markedLine : undefined}>
            {props.children}
          </FilePathLink>
        );
      }

      const href = props.href;
      if (href && !href.startsWith('#') && !URL_SCHEME.test(href)) {
        const candidate = parseWholePathCandidate(href.split('#')[0], { allowBareFileName: true });
        if (candidate) {
          return (
            <FilePathLink
              path={candidate.path}
              line={candidate.line}
              renderFallback={(children) => <BaseAnchor {...props}>{children}</BaseAnchor>}
            >
              {props.children}
            </FilePathLink>
          );
        }
      }

      return <BaseAnchor {...props} />;
    },

    code: (props) => {
      const text = soleText(props.node as HastLike | undefined);
      const isInline = !props.className?.includes('language-') && text !== null && !text.includes('\n');
      const candidate = isInline && text !== null ? parseWholePathCandidate(text) : null;
      if (!candidate) return <BaseCode {...props} />;
      return (
        <FilePathLink path={candidate.path} line={candidate.line}>
          <BaseCode {...props} />
        </FilePathLink>
      );
    },
  };
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `corepack pnpm vitest run test/renderer/components/filePathLinkComponents.test.ts`
Expected: PASS, all tests.

- [ ] **Step 6: Wire into LastOutputDisplay**

In `src/renderer/components/chat/LastOutputDisplay.tsx`:

1. Add imports. Put `import { remarkFilePathLinks } from '@renderer/utils/remarkFilePathLinks';` with the path-alias imports, and `import { withFilePathLinks } from './filePathLinkComponents';` with the relative imports.
2. At module level, below the imports:

```ts
/** Text output: paths in prose become file viewer links */
const TEXT_REMARK_PLUGINS = [remarkGfm, remarkFilePathLinks];
const linkedMarkdownComponents = withFilePathLinks(markdownComponents);
```

3. Below the existing `const mdComponents = ...` line, add:

```ts
  const textComponents = searchCtx ? withFilePathLinks(mdComponents) : linkedMarkdownComponents;
```

4. In the `if (type === 'text' && lastOutput.text)` branch only, change the `ReactMarkdown` to:

```tsx
          <ReactMarkdown remarkPlugins={TEXT_REMARK_PLUGINS} components={textComponents}>
```

Leave the other two `ReactMarkdown` uses in this file unchanged.

- [ ] **Step 7: Wire into MarkdownViewer and TextItem**

In `src/renderer/components/chat/viewers/MarkdownViewer.tsx`:

1. Add imports: `import { remarkFilePathLinks } from '@renderer/utils/remarkFilePathLinks';` with the path-alias imports, and `import { withFilePathLinks } from '../filePathLinkComponents';` with the relative imports.
2. Add to `MarkdownViewerProps`:

```ts
  /** When true, file paths in the text link to the right panel's file viewer */
  linkFilePaths?: boolean;
```

3. Below `const defaultComponents = createViewerMarkdownComponents(null);`:

```ts
const linkedDefaultComponents = withFilePathLinks(defaultComponents);
const DEFAULT_REMARK_PLUGINS = [remarkGfm];
const LINKED_REMARK_PLUGINS = [remarkGfm, remarkFilePathLinks];
```

4. Add `linkFilePaths = false,` to the destructured props. Replace the `const components = searchCtx ? ...` line with:

```ts
  const baseComponents = searchCtx ? createViewerMarkdownComponents(searchCtx) : defaultComponents;
  const components = !linkFilePaths
    ? baseComponents
    : searchCtx
      ? withFilePathLinks(baseComponents)
      : linkedDefaultComponents;
```

5. Change the `ReactMarkdown` line to:

```tsx
          <ReactMarkdown
            remarkPlugins={linkFilePaths ? LINKED_REMARK_PLUGINS : DEFAULT_REMARK_PLUGINS}
            components={components}
          >
```

In `src/renderer/components/chat/items/TextItem.tsx:54`:

```tsx
      <MarkdownViewer content={fullContent} maxHeight="max-h-96" copyable linkFilePaths />
```

- [ ] **Step 8: Run the renderer tests, typecheck and lint**

Run: `corepack pnpm vitest run test/renderer test/shared && corepack pnpm typecheck && corepack pnpm lint`
Expected: all pass, including `test/shared/utils/markdownSearchRendererAlignment.test.ts` (unchanged, because the base components are untouched). No type or lint errors. If lint flags `react-refresh/only-export-components` for `filePathLinkComponents.tsx`, rename it to `filePathLinkComponents.ts` and replace its JSX with `React.createElement` calls.

- [ ] **Step 9: Commit**

```bash
git add src/renderer/components/chat/FilePathLink.tsx src/renderer/components/chat/filePathLinkComponents.tsx src/renderer/components/chat/LastOutputDisplay.tsx src/renderer/components/chat/viewers/MarkdownViewer.tsx src/renderer/components/chat/items/TextItem.tsx test/renderer/components/filePathLinkComponents.test.ts
git commit -m "feat: link file paths in Claude's output to the file viewer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: The File section in the right panel

**Files:**
- Create: `src/renderer/hooks/useOpenFileContent.ts`
- Create: `src/renderer/components/fileViewer/TextFileView.tsx`
- Create: `src/renderer/components/fileViewer/FileViewerSection.tsx`
- Modify: `src/renderer/components/layout/RightPanel.tsx`

**Interfaces:**
- Consumes: `api.fileViewer` (Task 4); `OpenFileInPane`, `FILE_SECTION_KEY`, `closeFilePane`, `setFilePaneView` (Task 7); `RightPanelSection`; `markdownComponents`; `highlightLine` from `../chat/viewers/syntaxHighlighter`; `getBaseName` from `@renderer/utils/pathUtils`; `api.openPath`.
- Produces:
  ```ts
  export type OpenFileContentState =
    | { status: 'loading' }
    | { status: 'ready'; content: string; kind: FileViewKind }
    | { status: 'error'; reason: FileReadFailure };
  export function useOpenFileContent(path: string | null, projectRoot: string | null): OpenFileContentState | null;
  export const TextFileView: (props: { content: string; language: string; targetLine?: number }) => React.JSX.Element;
  export const FileViewerSection: (props: { tabId: string; file: OpenFileInPane; projectRoot: string | null; collapsed: boolean; onToggle: () => void }) => React.JSX.Element;
  ```

This task is UI wiring over tested pieces. It is checked by typecheck, lint, and the manual run in Task 11. The repo has no React Testing Library.

- [ ] **Step 1: Write useOpenFileContent**

Create `src/renderer/hooks/useOpenFileContent.ts`:

```ts
/**
 * Loads the file open in the viewer, watches it, and reloads it when it changes.
 * Keeps showing the old content while a reload is in flight.
 */

import { useEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';

import type { FileReadFailure, FileViewKind, ReadTextFileResult } from '@shared/types/api';

export type OpenFileContentState =
  | { status: 'loading' }
  | { status: 'ready'; content: string; kind: FileViewKind }
  | { status: 'error'; reason: FileReadFailure };

const READ_FAILED: ReadTextFileResult = { ok: false, reason: 'missing' };

export function useOpenFileContent(
  path: string | null,
  projectRoot: string | null
): OpenFileContentState | null {
  const [state, setState] = useState<OpenFileContentState | null>(null);
  const [version, setVersion] = useState(0);
  const loadedPathRef = useRef<string | null>(null);

  // Watch the open file; each change bumps the version, which reloads it
  useEffect(() => {
    const fileViewer = api.fileViewer;
    if (!path || !fileViewer) return;
    let watchId: string | null = null;
    let disposed = false;

    const stopListening = fileViewer.onChanged((event) => {
      if (event.id === watchId) setVersion((v) => v + 1);
    });
    void fileViewer.watch(path, projectRoot).then((id) => {
      if (disposed) {
        if (id) void fileViewer.unwatch(id);
        return;
      }
      watchId = id;
    });

    return () => {
      disposed = true;
      stopListening();
      if (watchId) void fileViewer.unwatch(watchId);
    };
  }, [path, projectRoot]);

  // Load (and reload) the content
  useEffect(() => {
    const fileViewer = api.fileViewer;
    if (!path || !fileViewer) {
      setState(null);
      loadedPathRef.current = null;
      return;
    }
    let cancelled = false;
    if (loadedPathRef.current !== path) setState({ status: 'loading' });

    void fileViewer
      .readText(path, projectRoot)
      .catch(() => READ_FAILED)
      .then((result) => {
        if (cancelled) return;
        loadedPathRef.current = path;
        setState(
          result.ok
            ? { status: 'ready', content: result.content, kind: result.kind }
            : { status: 'error', reason: result.reason }
        );
      });

    return () => {
      cancelled = true;
    };
  }, [path, projectRoot, version]);

  return state;
}
```

- [ ] **Step 2: Write TextFileView**

Create `src/renderer/components/fileViewer/TextFileView.tsx`:

```tsx
/**
 * TextFileView - A text file with line numbers and syntax highlighting.
 * Scrolls to and highlights the target line when one is given.
 */

import { useEffect, useMemo, useRef } from 'react';

import { highlightLine } from '../chat/viewers/syntaxHighlighter';

interface TextFileViewProps {
  content: string;
  /** Highlighter language or alias, e.g. "ts", "md", "text" */
  language: string;
  /** 1-based line to scroll to and highlight */
  targetLine?: number;
}

export const TextFileView = ({
  content,
  language,
  targetLine,
}: Readonly<TextFileViewProps>): React.JSX.Element => {
  const lines = useMemo(() => content.replace(/\n$/, '').split('\n'), [content]);
  const targetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    targetRef.current?.scrollIntoView({ block: 'center' });
  }, [targetLine, content]);

  const gutterWidth = `${String(lines.length).length + 1}ch`;

  return (
    <div
      className="h-full overflow-auto py-2 font-mono text-xs leading-5"
      style={{ backgroundColor: 'var(--code-bg)', color: 'var(--color-text)' }}
    >
      {lines.map((line, i) => {
        const lineNumber = i + 1;
        const isTarget = lineNumber === targetLine;
        return (
          <div
            key={lineNumber}
            ref={isTarget ? targetRef : undefined}
            className="flex"
            style={isTarget ? { backgroundColor: 'var(--highlight-bg-inactive)' } : undefined}
          >
            <span
              className="shrink-0 select-none pr-3 text-right"
              style={{ width: gutterWidth, color: 'var(--code-line-number)' }}
            >
              {lineNumber}
            </span>
            <span className="whitespace-pre pr-3">{highlightLine(line, language)}</span>
          </div>
        );
      })}
    </div>
  );
};
```

- [ ] **Step 3: Write FileViewerSection**

Create `src/renderer/components/fileViewer/FileViewerSection.tsx`:

```tsx
/**
 * FileViewerSection - The right panel's File section: the file a link in
 * Claude's output opened for this tab. Markdown renders formatted (with a
 * Raw toggle); other text shows with line numbers and highlighting.
 * Reloads when the file changes on disk.
 */

import ReactMarkdown from 'react-markdown';

import { api } from '@renderer/api';
import { markdownComponents } from '@renderer/components/chat/markdownComponents';
import { useOpenFileContent } from '@renderer/hooks/useOpenFileContent';
import { useStore } from '@renderer/store';
import { getBaseName } from '@renderer/utils/pathUtils';
import { Code, Copy, ExternalLink, Eye, FileText, X } from 'lucide-react';
import remarkGfm from 'remark-gfm';

import { RightPanelSection } from '../layout/RightPanelSection';

import { TextFileView } from './TextFileView';

import type { OpenFileInPane } from '@renderer/store/slices/uiSlice';

interface FileViewerSectionProps {
  tabId: string;
  file: OpenFileInPane;
  projectRoot: string | null;
  collapsed: boolean;
  onToggle: () => void;
}

const HEADER_BUTTON =
  'rounded p-1 transition-colors hover:bg-[var(--color-surface-overlay)] disabled:cursor-not-allowed disabled:opacity-40';

/** Highlighter language from the file extension; highlightLine accepts aliases like "ts" */
function languageForPath(filePath: string): string {
  const match = /\.([^./]+)$/.exec(filePath);
  return match ? match[1].toLowerCase() : 'text';
}

/** Centered muted message for loading and error states */
const Message = ({ children }: Readonly<{ children: React.ReactNode }>): React.JSX.Element => (
  <div
    className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-xs"
    style={{ color: 'var(--color-text-muted)' }}
  >
    {children}
  </div>
);

export const FileViewerSection = ({
  tabId,
  file,
  projectRoot,
  collapsed,
  onToggle,
}: Readonly<FileViewerSectionProps>): React.JSX.Element => {
  const closeFilePane = useStore((s) => s.closeFilePane);
  const setFilePaneView = useStore((s) => s.setFilePaneView);
  const content = useOpenFileContent(file.path, projectRoot);

  const isMarkdown = content?.status === 'ready' && content.kind === 'markdown';
  const openInDefaultApp = (): void => {
    void api.openPath(file.path, projectRoot ?? undefined);
  };

  const actions = (
    <>
      {isMarkdown && (
        <button
          type="button"
          onClick={() => setFilePaneView(tabId, file.view === 'rendered' ? 'raw' : 'rendered')}
          title={file.view === 'rendered' ? 'Show raw markdown' : 'Show rendered markdown'}
          className={HEADER_BUTTON}
          style={{ color: 'var(--color-text-muted)' }}
        >
          {file.view === 'rendered' ? <Code className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      )}
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(file.path)}
        title="Copy path"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <Copy className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={openInDefaultApp}
        title="Open in default app"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <ExternalLink className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => closeFilePane(tabId)}
        title="Close file"
        className={HEADER_BUTTON}
        style={{ color: 'var(--color-text-muted)' }}
      >
        <X className="size-3.5" />
      </button>
    </>
  );

  let body: React.ReactNode;
  if (!content || content.status === 'loading') {
    body = <Message>Loading…</Message>;
  } else if (content.status === 'error') {
    body =
      content.reason === 'missing' ? (
        <Message>
          <p>File no longer exists.</p>
          <p className="break-all">{file.path}</p>
        </Message>
      ) : content.reason === 'denied' ? (
        <Message>{"This file can't be shown."}</Message>
      ) : (
        <Message>
          <p>{content.reason === 'too-large' ? 'This file is too large to show here.' : 'This file is not text.'}</p>
          <button
            type="button"
            onClick={openInDefaultApp}
            className="rounded-md border px-3 py-1.5 transition-colors hover:bg-surface-raised"
            style={{ borderColor: 'var(--color-border-emphasis)', color: 'var(--color-text)' }}
          >
            Open in default app
          </button>
        </Message>
      );
  } else if (content.kind === 'markdown' && file.view === 'rendered') {
    body = (
      <div className="h-full overflow-auto px-4 py-3">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {content.content}
        </ReactMarkdown>
      </div>
    );
  } else {
    body = (
      <TextFileView
        content={content.content}
        language={content.kind === 'markdown' ? 'markdown' : languageForPath(file.path)}
        targetLine={file.line}
      />
    );
  }

  return (
    <RightPanelSection
      title="File"
      icon={<FileText className="size-3.5 shrink-0" />}
      detail={getBaseName(file.path)}
      detailTitle={file.path}
      collapsed={collapsed}
      onToggle={onToggle}
      actions={actions}
    >
      {body}
    </RightPanelSection>
  );
};
```

- [ ] **Step 4: Render it in RightPanel**

In `src/renderer/components/layout/RightPanel.tsx`:

1. Update the header comment's second paragraph to begin: `Stacks foldable sections top to bottom: the file the active session tab opened from a link (if any), then one per plugin pane ...`.
2. Change the uiSlice import to `import { FILE_SECTION_KEY, pluginSectionKey, TERMINAL_SECTION_KEY } from '@renderer/store/slices/uiSlice';` and add `import { FileViewerSection } from '../fileViewer/FileViewerSection';` before the `PluginPane` import.
3. Add `activeTabId` and `openFile` to the `useShallow` selector result and its destructuring:

```ts
        activeTabId: isSession ? tab.id : null,
        openFile: isSession ? s.openFilesByTab[tab.id] : undefined,
```

4. Directly inside the outer `<div ...>`, before `{showPluginPanes && ...}`:

```tsx
      {openFile && activeTabId && (
        <FileViewerSection
          key={activeTabId}
          tabId={activeTabId}
          file={openFile}
          projectRoot={activeCwd}
          collapsed={!!collapsedSections[FILE_SECTION_KEY]}
          onToggle={() => toggleSection(FILE_SECTION_KEY)}
        />
      )}
```

- [ ] **Step 5: Typecheck, lint and run all tests**

Run: `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test`
Expected: no type or lint errors. All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/renderer/hooks/useOpenFileContent.ts src/renderer/components/fileViewer src/renderer/components/layout/RightPanel.tsx
git commit -m "feat: File section in the right panel shows linked files

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Manual verification in the app

**Files:** none, unless a fix is needed.

- [ ] **Step 1: Prepare a file in a Claude temp folder**

```bash
mkdir -p /private/tmp/claude-501/s/manual-check/scratchpad
printf '# Epic rewrite\n\n- one\n- two\n\n```ts\nconst a = 1;\n```\n' > /private/tmp/claude-501/s/manual-check/scratchpad/epic-3998-rewrite.md
```

- [ ] **Step 2: Run the app and open a session**

Run: `corepack pnpm dev`. Open a local session tab and send this prompt:

```
Reply with exactly this sentence and nothing else: The draft rewrite of #3998 is in /private/tmp/claude-501/s/manual-check/scratchpad/epic-3998-rewrite.md. I haven't posted it.
```

If the composer is not available, use any existing session whose output mentions a file inside the project, such as `src/main/utils/pathValidation.ts:103`.

- [ ] **Step 3: Check each behaviour**

1. The path in the reply shows in link colour and the trailing period does not. Hovering shows the full path.
2. Clicking it opens the right panel if it was hidden, with a "File" section at the top showing `epic-3998-rewrite.md`. The markdown renders with a list and a code block.
3. The Raw toggle shows numbered, highlighted source. Toggling back renders it again.
4. Run `printf '\n- three\n' >> /private/tmp/claude-501/s/manual-check/scratchpad/epic-3998-rewrite.md`. Within about a second the section shows "three" with no click.
5. Ask Claude for `src/main/utils/pathValidation.ts:103` in inline code. Clicking it shows the file as text, scrolled to line 103 with the line highlighted.
6. A path outside the allowed roots, like `/etc/hosts`, stays plain text.
7. Run `rm /private/tmp/claude-501/s/manual-check/scratchpad/epic-3998-rewrite.md`. The section shows "File no longer exists." and the path.
8. Close the tab. Open another session tab. The File section is gone.
9. In-session search (Cmd+F) for a word inside a linked path highlights it, and next/previous still moves through matches.

- [ ] **Step 4: Clean up**

```bash
rm -rf /private/tmp/claude-501/s/manual-check
```

- [ ] **Step 5: Commit any fixes**

If any check failed and you fixed it, commit the fix with a message that names the behaviour, ending with the Co-Authored-By line. If everything passed, there is nothing to commit.
