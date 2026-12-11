# Context in the right panel

Date: 12-11-2026
Branch: `feat/context-in-right-panel` (from `feat/file-viewer-pane`; rebase onto `main` after PR #12 merges)

## Problem

The session context view opens from a floating "Context (N)" button at the top of the chat. It toggles its own 320 px sidebar inside the chat area, separate from the right panel that already stacks File, plugin panes and Terminal. Two side panels compete for space, and the floating button needs layout workarounds in the chat.

## Goal

The context view becomes a **Context** section in the right panel. The floating button and the in-chat sidebar go away.

## Behaviour

- A **Context** section in the right panel, placed after File and before the plugin panes.
- Shown for any session tab, local or SSH, that has at least one context injection. Hidden when there are none.
- Section title "Context". Detail shows the item count, e.g. `12 items` (`1 item` for one).
- Collapsible like the other sections. Starts **collapsed**. The collapsed state is shared across tabs, like the other sections.
- The panel body is the existing `SessionContextPanel` without its close button: phase picker, view toggles, categories and token totals stay as they are.
- `/context` opens the right panel if it is closed and expands the Context section.
- Clicking a turn, tool or user message in the panel scrolls that tab's chat to it and highlights it, exactly as today. This works when the tab is in a split pane.
- Removed:
  - the floating "Context (N)" button
  - the in-chat sidebar
  - the `-2rem` top margin and `STICKY_BUTTON_OFFSET` that made room for the button
  - the "Bottom" button's shift when the sidebar was open (`CONTEXT_PANEL_WIDTH_PX`)
  - the per-tab `showContextPanel` state

## Architecture

```text
RightPanel
  <FileViewerSection/>
  <ContextSection key={activeTabId} tabId={activeTabId}/>     NEW components/layout/ContextSection.tsx
     useSessionContextInjections(tabId)                      NEW hooks/useSessionContextInjections.ts
     <RightPanelSection title="Context" detail="12 items">
       <SessionContextPanel (no onClose) .../>
     onNavigateToTurn / ToTool / ToUserGroup
        -> requestContextNavigation(tabId, target)
  plugin panes, Terminal

ChatHistory (one per tab per pane)
  reads its tab's contextNavRequest
     -> existing handleNavigateToTurn / handleNavigateToTool / handleNavigateToUserGroup
     -> consumeContextNavRequest(tabId, id)
```

### `useSessionContextInjections(tabId)`

- Moves the `allContextInjections` / `lastAiGroupTotalTokens` calculation out of `ChatHistory.tsx` unchanged.
- Reads the tab's `sessionContextStats`, `conversation` and `sessionPhaseInfo` from `tabSessionData` (with the same global fallback `ChatHistory` uses), and the tab's `selectedContextPhase` from `tabUISlice`.
- Returns `{ injections, totalTokens, phaseInfo, selectedPhase, setSelectedPhase, projectRoot }`.
- `ChatHistory` no longer calculates injections.

### Context navigation requests (`tabUISlice`)

- New per-tab field: `contextNavRequest?: ContextNavRequest`.
- `ContextNavRequest = { id: string; kind: 'turn' | 'tool' | 'userGroup'; turnIndex: number; toolUseId?: string }`.
- `requestContextNavigation(tabId, target)` stores the target with a fresh `id` (`generateUUID`), so clicking the same item twice navigates twice.
- `consumeContextNavRequest(tabId, id)` clears the request only if its `id` matches.
- `ChatHistory` watches its own tab's request in an effect and runs the matching existing handler, then consumes it. It consumes the request even when the target cannot be found, so it never fires again later.
- Kept separate from `pendingNavigation` (`tabSlice`), which is built for error and search payloads.
- `cleanupTabUIState` already removes the whole per-tab UI state when a tab closes.

### Section collapse and `/context` (`uiSlice`)

- New constant `CONTEXT_SECTION_KEY = 'context'`.
- Initial `rightPanelCollapsedSections` becomes `{ [CONTEXT_SECTION_KEY]: true }`, so the section starts collapsed. Any full-state reset that sets `rightPanelCollapsedSections` uses the same default.
- `/context` in `PromptComposer` calls the existing `revealRightPanelSections([CONTEXT_SECTION_KEY])`.

### Removals

- `showContextPanel` in `tabUISlice` (state, default, `setContextPanelVisibleForTab`) and in `tabs.ts` / `tabSlice` (`setTabContextPanelVisible`).
- `isContextPanelVisible` / `setContextPanelVisible` in `useTabUI`.
- In `ChatHistory`: the sticky button, `isContextButtonHovered`, the sidebar, `CONTEXT_PANEL_WIDTH_PX` use, the margin and offset workarounds.
- Any test or doc (`src/renderer/components/CLAUDE.md`, root `CLAUDE.md` display surfaces line) that names the removed pieces is updated.
- `SessionContextPanel` is unchanged. Its `onClose` is already optional.

## Edge cases

- **No session, or no injections:** the section is not rendered.
- **Tab switch:** the section is keyed by tab id, so no state leaks across tabs. The phase selection stays per tab.
- **Target missing or not loaded:** the existing handlers return quietly. The request is still consumed.
- **Tab's chat not mounted:** the request waits in the store until that tab's `ChatHistory` mounts and consumes it.
- **Narrow panel:** the panel was built for a fixed 320 px. It must wrap cleanly at the right panel's minimum width. Checked by hand.

## Testing

- `test/renderer/hooks/useSessionContextInjections.test.ts`: same injections and total as the old `ChatHistory` calculation, including a selected phase and a phase that is not found.
- `test/renderer/store/tabUISlice.test.ts`: request, consume, mismatched id ignored, repeat request gets a new id, removed on tab cleanup.
- `test/renderer/store/uiSlice.test.ts`: Context starts collapsed; `revealRightPanelSections([CONTEXT_SECTION_KEY])` opens the panel and expands it.
- By hand in `pnpm dev`:
  - section shows with its count
  - collapse and expand
  - `/context` with the panel closed
  - jump to a turn, a tool and a user message
  - the phase picker
  - split panes
  - no gap left at the top of the chat
  - the "Bottom" button sits in the right place
  - narrow panel width

## Out of scope

- Changing what `SessionContextPanel` shows or how it calculates.
- Persisting the section's collapsed state across app restarts.

## Decisions

- 12-11-2026: The Context section is desktop-only (Electron), like the Terminal and the prompt composer. In browser mode (`pnpm standalone`, Docker) the right panel does not render, so the Context view is not available there. The product is used as the bundled desktop app.
