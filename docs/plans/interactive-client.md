# Plan: Interactive Claude Code client

Status: agreed 12-09-2026, not started. Branch with the POC: `poc/embedded-terminal` (uncommitted).

## Goal

Turn this read-only session viewer into the main way to work with Claude Code: send prompts, approve
tools, answer questions, and start sessions from the app, while the existing chat view shows the
conversation live.

**Done for the first version:** a full workday without opening the terminal for Claude Code.
Whatever sends you back to the terminal becomes the next item.

## Decisions

### Audience, repo, platform

| Decision | Choice |
|---|---|
| Audience | Personal daily driver first, teammates later |
| Repo | This fork only. Nothing goes upstream (see "Upstream" below) |
| Tracking upstream | Add an `upstream` remote and merge upstream periodically. Keep interactive code in its own folders so merges stay cheap |
| Distribution to teammates | They clone and build from source. Do not ship packaged builds (see "Licensing") |
| Platform | Electron. Revisit native macOS only if Electron is still the bottleneck after the polish work |

### Runtime

| Decision | Choice |
|---|---|
| Role | Primary client, not a companion to the terminal |
| Claude Code binary | User's installed `claude` via `pathToClaudeCodeExecutable`, falling back to the SDK's bundled binary |
| Where it works | Local Electron mode only. Not SSH contexts, not browser/standalone mode |
| Session already running elsewhere | Composer is disabled and the session is read-only, with a notice |
| Parallel sessions | Yes. Tab badges for working, needs approval, and finished. macOS notification when a background tab needs approval or finishes |
| Process lifetime | Stops when its tab closes or after 30 idle minutes. Restarts transparently on the next prompt |
| Sign-in missing or expired | Composer says to run `claude` and use `/login` in a terminal, with a Retry button. Session stays readable |

### Composer and layout

- The user's message appears instantly as a pending bubble and is replaced by the saved message when
  it lands in the JSONL.
- Permission, question and plan cards float over the bottom of the chat instead of pushing it up.
  The chat gets bottom padding so nothing hides behind them.
- Status ("Claude is working…"), Stop, and the permission-mode switcher sit in one fixed-height row
  inside the composer. The composer only grows when the user types multiple lines.
- The chat stays pinned to the bottom while the user is at the bottom. If they scrolled up, it stays
  put and shows a "↓ New activity" pill.
- Keyboard shortcuts mirror the CLI: Esc interrupts, Shift+Tab cycles the permission mode, Up arrow
  recalls prompt history, Shift+Enter or Option+Enter adds a new line, Ctrl+C clears the input.
  None may clash with the app's existing Cmd shortcuts.

### Slash commands

- The `/` menu is built at runtime from `Query.supportedCommands()`: all skills, custom commands,
  plugin commands, and built-ins that work as text (about 139 of 149 on 12-09-2026). Show the
  description and `argumentHint`. Selecting one sends it as prompt text.
- Newly installed skills appear after `Query.reloadSkills()`.
- Menu-style built-ins rebuilt in the first version (tier 1):
  - `/model` picker: `supportedModels()`, `setModel()`
  - Permission mode (covers `/permissions`): `setPermissionMode()`
  - `/mcp` server list with enable, disable and reconnect: `mcpServerStatus()`,
    `toggleMcpServer()`, `reconnectMcpServer()`
  - `/context` usage: `getContextUsage()`, or the app's existing context panel
  - `/resume`: the app's own session list
- Verified 12-09-2026: in headless mode built-ins such as `/context`, `/model`, `/mcp`, `/usage`,
  `/config` and `/color` print text that is saved to the JSONL as local-command output, so the app
  sends every command as text. `/clear` is the exception for now (it starts a new conversation the
  tab would not follow) and opens in the terminal. The menu always ends with "Open in Terminal".
- Every other menu-style command shows in the menu with an "Open in Terminal" action that runs
  `claude --resume <id>` in the user's terminal app. Not planned: `/config`, `/output-style`,
  `/memory`, `/status`, `/usage-credits`, `/extra-usage`, `/auto-mode-setup`, `/design`,
  `/import`, `/ultrareview` confirmation, `/color`, `/focus`, `/theme`, `/vim`, `/login`.

### Mentions and attachments

- `@` autocompletes files and folders in the session's working directory (`git ls-files`, plus
  folders). Subagents and MCP resources are out of scope for now.
- Headless mode expands `@path` like the CLI (verified 12-09-2026), so mentions are sent as text.
- Images can be pasted or dragged into the composer and sent as image content blocks.

### Approvals and questions

- Permission card: Allow once, Always allow (returns the SDK's `suggestions` as
  `updatedPermissions`, like the CLI's "don't ask again"), and Deny with an optional note to Claude.
  Respect `defaultToNo` and `suppressAlwaysAllowRule` from `canUseTool`.
- Permission-mode switcher (ask, accept edits, plan, auto) that starts from the user's
  `permissions.defaultMode` setting instead of always forcing `default`.
- Claude's multiple-choice questions: a card with option buttons and a free-text "Other".
- Plan approval in plan mode: a card with the rendered plan and approve or keep-planning choices.
- MCP elicitation requests: declined with a note to use the terminal.
- Verified 12-10-2026 against Claude Code 2.1.341:
  - AskUserQuestion reaches `canUseTool`. Answering with `allow` and
    `updatedInput.answers` (question text → label) gives Claude the answer.
  - ExitPlanMode carries the plan as `input.plan`. Approving moves the session to `default`;
    adding `updatedPermissions: [setMode acceptEdits]` moves it to accept edits instead.
  - Without `permissionMode`, the init message reports the settings `defaultMode`, and `status`
    messages report later mode changes.
  - A process started without a prompt (for `/mcp`) only appends CLI metadata lines (mode, cost)
    to the JSONL when it closes, the same as any CLI exit.
  - `default` and `opus` in `supportedModels()` can resolve to the same model ID.
- Bare `/model`, `/mcp`, `/context` and `/resume` open the app's own UI: model picker, MCP
  server list, the tab's context panel, and the command palette. With arguments they are sent as
  text.

### Plugin panes

- Panels that plugins open (for example `/git` from the source-control plugin) show in a pane on
  the right of the session tab, beside the chat and the composer. Several open panes show as tabs.
- The app attaches each session process it runs as a remote `desktop` surface and draws the
  element trees the CLI sends. Clicks, typing and picks go back to the plugin. All of it lives in
  `src/main/services/agent/pluginSurface.ts`.
- Verified 12-10-2026 against Claude Code 2.1.341 (Agent SDK 0.3.337):
  - The requests (`ui_attach`, `ui_render`, `ui_press`, `ui_input`, `ui_select`, `ui_pane_show`,
    `ui_close`) are internal to Claude Code and not in the SDK types. The app sends them through
    the query's own `request()` method.
  - `ui_attach` must send `viewport.isFullscreen: true`. Without it `/git` answers "no attached
    surface places panes".
  - The CLI pushes `system` messages `ui_panes` (open panes) and `ui_invalidate` (redraw).
  - `ui_render` must fill in the Pane site's props (`title`, `isFocused`, `bodyColumns`,
    `placement`, `scroll`, `view`). Plugins size text from `bodyColumns`; with empty props
    source-control cut every branch name and commit subject to "…".
  - `/git` opened its pane, a press on History redrew it, and `ui_close` removed it.
- If attaching fails, sessions work as before and no pane shows.
- Not built yet: the band plugins draw above the prompt (`AbovePrompt`), scrolling reports
  (`ui_scroll`), and plugin surface modules (`Client`).

### New sessions

- "New session" button on each project in the sidebar, plus Cmd+N for the current project.
- No "Open folder…" for projects Claude has never run in.

### Streaming

- Nice to have, not required. If built: stream partial text from the SDK
  (`includePartialMessages`) into a live bubble, replaced by the saved message when it lands.

### Testing

- Vitest unit tests for `AgentSessionManager` with a mocked SDK, and for composer logic (menus,
  history, permission and question flows).
- A manual checklist before calling each phase done. No end-to-end tests against live Claude.

## Build order

Each phase should be usable on its own.

1. **Foundations.** Installed `claude` binary. Layout fix. Read-only state for sessions running
   elsewhere. Process lifetime. Parallel sessions with badges and notifications.
2. **Input.** `/` menu with "Open in Terminal" fallback. `@` files and folders. Image paste and drop.
   CLI keyboard shortcuts. Shift+Tab mode cycling moves to step 3 with the mode switcher.
3. **Approvals and questions.** Full permission card. Mode switcher. `/model`, `/mcp`, `/context`,
   and `/resume` mapped to the session list. Question and plan cards. Sign-in message.
4. **New sessions.** Sidebar button and Cmd+N.
5. **Streaming,** if possible.

Then the workday test.

## Current POC (starting point)

Uncommitted on `poc/embedded-terminal`:

- `src/main/services/agent/AgentSessionManager.ts`: one long-lived Agent SDK `query()` per
  session, fed by a streaming input queue. Resumes the session ID in the cwd recorded in the
  JSONL. Uses the `claude_code` system prompt preset and user, project and local settings.
  Routes `canUseTool` to the renderer. Interrupt does not surface as an error.
- `src/main/ipc/agent.ts`, `src/preload/index.ts`, `src/shared/types/api.ts`: the `agent` IPC API
  (sendPrompt, interrupt, respondPermission, getState, status and permission events). Optional on
  `ElectronAPI`, so browser mode is unaffected.
- `src/renderer/components/chat/PromptComposer.tsx`: input, Stop, Allow/Deny cards.
- `src/renderer/components/layout/SessionTabContent.tsx`: docks the composer under the chat.
- `electron.vite.config.ts`: keeps `@anthropic-ai/claude-agent-sdk` external.

Verified 12-09-2026 with throwaway sessions:

- Uses the existing Claude login (`apiKeySource: none`). No API key needed.
- Resume appends to the same JSONL, so the chat view updates live.
- Allow and Deny work. Stop returns to idle and the next prompt still works.
- The SDK runs a real query from Electron's main process.
- A session started in the terminal can be continued from the app with full context.

## Facts this plan depends on

- **Upstream.** In issue #35 (closed 02-23-2026) the maintainer wrote: "the core focus of this
  project is strictly debugging and session analysis. Adding an interactive terminal falls outside
  our current scope." Hence fork only.
- **Licensing.** `@anthropic-ai/claude-agent-sdk` and its platform packages are "© Anthropic PBC.
  All rights reserved. Use is subject to the Legal Agreements outlined here:
  https://code.claude.com/docs/en/legal-and-compliance." Check those terms before ever shipping a
  packaged build to others.
- **Slash commands.** `supportedCommands()` returned 149 commands on 12-09-2026 (94 skills and
  custom or plugin commands, 55 built-ins), identical for the installed CLI 2.1.341 and the bundled
  binary. Headless mode already omits `/resume`, `/login`, `/permissions`, `/memory`, `/status`,
  `/help`, `/hooks`, `/theme` and `/vim`.

## Known gaps and risks

- Packaging the SDK into a release build is not handled. Dev only, which is fine under the
  build-from-source decision.
- `pnpm-workspace.yaml` ignores Electron's install script. On this machine the Electron binary was
  unpacked into `node_modules/electron` by hand, so a fresh `pnpm install` may break `pnpm dev`.
- Detecting "running in another process" relies on the app's existing ongoing-session detection.
  It must tell the app's own processes apart from external ones.
- Plugin panes use internal Claude Code requests. A Claude Code update may change them; the
  attach then fails quietly and no pane shows.
- A plugin pane lives only while the app's process for the session runs. The idle stop and
  closing the tab close it.
- Restarting the dev app ends any session the app is running. Those sessions resume from the app
  or the terminal with full context.
