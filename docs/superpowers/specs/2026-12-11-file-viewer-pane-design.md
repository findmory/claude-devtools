# File viewer pane: click file paths in Claude output to view them

Date: 12-11-2026
Status: approved

## Goal

When Claude's output mentions a file, for example

> The draft rewrite of #3998 is in /private/tmp/claude-501/s/999746773624/scratchpad/epic-3998-rewrite.md. I haven't posted it.

the path is a link. Clicking it opens the file in a "File" section of the right pane. Markdown renders formatted. Other text files show with syntax highlighting.

## Decisions

- **Read scope:** project folder, `~/.claude`, and Claude temp folders (`/tmp/claude-*`, `/private/tmp/claude-*`). Nothing else.
- **File types:** markdown (rendered, with a raw toggle) and text/code (syntax highlighted). Binary files and images are never linked.
- **Viewer:** a native React section in the right pane. No embedded Chrome/webview.
- **Out of scope:** images, multiple file tabs, editing.

## 1. Path detection

Candidates come from assistant markdown text:

- Bare paths in prose: absolute (`/...`), home (`~/...`), and relative paths that contain a `/` and end in a file extension (`docs/x.md`).
- Inline code whose entire content is a path (`` `src/foo.ts` ``).
- Markdown links whose `href` has no URL scheme (`[spec](docs/spec.md)`).

Rules:

- A trailing `:LINE` or `:LINE:COL` is removed from the path and kept as the target line.
- Trailing sentence punctuation (`.`, `,`, `;`, `:`, `)`, `]`, quotes) is not part of the path.
- Anything with a URL scheme (`http:`, `https:`, `file:`, `mailto:`) is not a candidate. Web links keep opening in the system browser.
- Relative paths are resolved against the session's working directory (`selectTabCwd`).

A candidate is rendered as a link only after the main process confirms it is viewable (section 2). Until then, and when it is refused, it renders exactly as it does today.

Implementation: a pure extraction function (`src/renderer/utils/filePathLinks.ts`), a small remark plugin that splits text nodes into text plus `filePath` link nodes, and checks inside the `code` and `a` renderers of `markdownComponents.tsx`. Search highlighting must keep working on linked text.

## 2. Main process

- `isPathWithinAllowedDirectories` (`src/main/utils/pathValidation.ts`) also allows Claude temp roots: on macOS/Linux, any directory directly under `/tmp` or `/private/tmp` whose name starts with `claude-`, and everything inside it. Symlink and sensitive-pattern checks are unchanged.
- New IPC handlers in `src/main/ipc/utility.ts`:
  - `file:check-viewable(paths: string[], projectRoot: string | null)` → `Record<string, { viewable: boolean; resolvedPath?: string; kind?: 'markdown' | 'text' }>`. Viewable means: passes `validateFilePath`, exists, is a regular file, size ≤ 2 MB, extension or content sniff says text.
  - `file:read-text(path, projectRoot)` → `{ ok: true, content, kind, size, mtimeMs } | { ok: false, reason: 'missing' | 'too-large' | 'binary' | 'denied' }`.
  - `file:watch(path, projectRoot)` / `file:unwatch(id)` with change events sent to the renderer through a `file:changed` channel, debounced 100 ms. One watcher per open file.
- Results are exposed through `src/preload/index.ts` and typed in `@shared/types/api`.

## 3. Right pane

- A new "File" section at the top of `RightPanel`, built with `RightPanelSection`. The title is the file name. Hovering shows the full path.
- Header actions: Rendered/Raw toggle (markdown only), Copy path, Open in default app (`shell:openPath`), Close.
- Markdown uses `react-markdown` + `remark-gfm` + `markdownComponents`, the same setup as MemoryView, including mermaid and code blocks. Text files use `highlightLine` from `viewers/syntaxHighlighter` with line numbers. When a target line is given, the view scrolls to it and highlights it.
- One open file per session tab. Opening another file replaces it. Opening a file expands the right panel if it is collapsed and unfolds the File section.
- State is kept in `uiSlice`, keyed by tab id: `openFilesByTab: Record<tabId, { path, line?, view: 'rendered' | 'raw' }>`. Actions: `openFileInPane`, `closeFilePane`, `setFilePaneView`. The tab's entry is cleared when the tab closes.
- The section reloads content when `file:changed` fires for the open file.

## 4. Errors

- File deleted after linking: the section shows "File no longer exists" and the path.
- Too large or binary at read time: short message plus "Open in default app".
- Refused paths are never linked, so no refusal state is shown.
- Main process handlers follow the house rule: try/catch, log, return a safe result.

## 5. Tests

- `test/renderer/utils/filePathLinks.test.ts`: prose paths, backtick paths, `:line` and `:line:col` suffixes, trailing punctuation, relative paths, URLs not matched, paths with spaces not matched.
- `test/main/utils/pathValidation.test.ts`: `/private/tmp/claude-501/x.md` allowed, `/tmp/other/x.md` refused, symlink from a temp folder to outside refused, sensitive pattern inside temp refused.
- `test/main/ipc/fileViewer.test.ts`: check-viewable and read-text for markdown, text, binary, too large, missing.
- `test/renderer/store/uiSlice` file pane actions.
- Manual: run the app, click the scratchpad path from the example, confirm it renders, then edit the file and confirm it reloads.
