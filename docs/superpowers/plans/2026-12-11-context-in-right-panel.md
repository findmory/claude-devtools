# Context in the Right Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the session context view from the chat's floating button and in-chat sidebar into a collapsible **Context** section of the right panel.

**Architecture:** A pure function computes the context view from per-tab store data, and a thin hook exposes it to a new `ContextSection` in `RightPanel`. Clicks in the panel post a per-tab navigation request to `tabUISlice`, which `ChatHistory` consumes with its existing jump handlers. The floating button, the in-chat sidebar and the per-tab `showContextPanel` state are removed.

**Tech Stack:** Electron, React 18, TypeScript, Zustand, Tailwind, Vitest (happy-dom, no React Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-11-context-in-right-panel-design.md`

## Global Constraints

- Use `corepack pnpm` for every command.
- Import order: external packages, then path aliases (`@renderer/*`, `@shared/*`), then relative imports. Renderer utils and hooks have no barrel exports; import from the file.
- Style with theme CSS variables only. No new theme tokens.
- No new dependencies.
- No em dashes in code comments or UI text.
- Section title is exactly `Context`. Detail is `${n} items`, or `1 item` when n is 1.
- Section order in `RightPanel`: File, Context, plugin panes, Terminal.
- Context shows for any session tab, local or SSH, with at least one injection. Hidden otherwise.
- `CONTEXT_SECTION_KEY = 'context'`; the section starts collapsed.
- `/context` calls the existing `revealRightPanelSections([CONTEXT_SECTION_KEY])`.
- Navigation request `id` comes from `generateUUID` (`@renderer/utils/stringUtils`).
- Lint only the files you change: `corepack pnpm exec eslint <files>`. Do not run `corepack pnpm lint` on the whole tree.
- Typecheck (`corepack pnpm typecheck`) must report 0 errors.
- Every commit message ends with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Branch: `feat/context-in-right-panel`.

### Departures from the spec

- `ContextNavRequest` is a discriminated union on `kind` rather than one object with an optional `toolUseId`. Same fields, stricter type.
- `SessionContextPanel` loses one style: its root `borderLeft`. Inside the right panel it would draw a second border next to the panel's own.
- The context calculation lives in a pure function `computeSessionContextView` (tested directly) with a thin hook around it, because the repo has no React Testing Library.

## File Structure

| File | Change | Responsibility |
|------|--------|----------------|
| `src/renderer/utils/sessionContextView.ts` | Create | Pure calculation of the injections and token total for a tab |
| `src/renderer/hooks/useSessionContextInjections.ts` | Create | Reads per-tab store data, memoizes the view, exposes phase selection |
| `src/renderer/store/slices/tabUISlice.ts` | Modify | `contextNavRequest` + request/consume actions; later remove `showContextPanel` |
| `src/renderer/store/slices/uiSlice.ts` | Modify | `CONTEXT_SECTION_KEY`, collapsed by default |
| `src/renderer/components/layout/ContextSection.tsx` | Create | The right panel section wrapping `SessionContextPanel` |
| `src/renderer/components/layout/RightPanel.tsx` | Modify | Render `ContextSection` after File |
| `src/renderer/components/chat/SessionContextPanel/index.tsx` | Modify | Drop root `borderLeft` |
| `src/renderer/components/chat/PromptComposer.tsx` | Modify | `/context` reveals the section |
| `src/renderer/components/chat/ChatHistory.tsx` | Modify | Consume navigation requests; remove button, sidebar and offsets |
| `src/renderer/hooks/useTabUI.ts`, `src/renderer/types/tabs.ts`, `src/renderer/store/slices/tabSlice.ts` | Modify | Remove `showContextPanel` plumbing |
| `CLAUDE.md`, `src/renderer/components/CLAUDE.md` | Modify | Docs |

---

### Task 1: Context view calculation and hook

**Files:**
- Create: `src/renderer/utils/sessionContextView.ts`
- Create: `src/renderer/hooks/useSessionContextInjections.ts`
- Test: `test/renderer/utils/sessionContextView.test.ts`

**Interfaces:**
- Consumes: store fields `tabSessionData[tabId].{conversation, sessionContextStats, sessionPhaseInfo, sessionDetail}` with global fallbacks `s.conversation`, `s.sessionContextStats`, `s.sessionPhaseInfo`, `s.sessionDetail`; `s.tabUIStates.get(tabId)?.selectedContextPhase`; `s.setSelectedContextPhaseForTab(tabId, phase)`.
- Produces:
  - `computeSessionContextView(stats: Map<string, ContextStats> | null, conversation: SessionConversation | null, phaseInfo: ContextPhaseInfo | null, selectedPhase: number | null): SessionContextView`
  - `interface SessionContextView { injections: ContextInjection[]; totalTokens: number | undefined }`
  - `useSessionContextInjections(tabId: string): { injections: ContextInjection[]; totalTokens: number | undefined; phaseInfo: ContextPhaseInfo | null; selectedPhase: number | null; setSelectedPhase: (phase: number | null) => void; projectRoot: string | undefined }`

- [ ] **Step 1: Write the failing test**

`test/renderer/utils/sessionContextView.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { computeSessionContextView } from '../../../src/renderer/utils/sessionContextView';

import type {
  ContextInjection,
  ContextPhaseInfo,
  ContextStats,
} from '../../../src/renderer/types/contextInjection';
import type { SessionConversation } from '../../../src/renderer/types/groups';

const inj = (id: string): ContextInjection => ({ id }) as unknown as ContextInjection;

function aiItem(id: string, turnIndex: number, usage?: Record<string, number>): unknown {
  return {
    type: 'ai',
    group: {
      id,
      turnIndex,
      responses: usage ? [{ type: 'assistant', usage }] : [],
    },
  };
}

function conversationOf(items: unknown[]): SessionConversation {
  return { items } as unknown as SessionConversation;
}

function statsOf(entries: Record<string, ContextInjection[]>): Map<string, ContextStats> {
  return new Map(
    Object.entries(entries).map(([id, list]) => [
      id,
      { accumulatedInjections: list } as unknown as ContextStats,
    ])
  );
}

describe('computeSessionContextView', () => {
  it('returns nothing without stats or items', () => {
    expect(computeSessionContextView(null, null, null, null)).toEqual({
      injections: [],
      totalTokens: undefined,
    });
    expect(
      computeSessionContextView(statsOf({}), conversationOf([]), null, null).injections
    ).toEqual([]);
  });

  it('uses the last AI group by default and sums its last usage', () => {
    const conversation = conversationOf([
      aiItem('g1', 0, { input_tokens: 1 }),
      { type: 'user', group: { id: 'u1' } },
      aiItem('g2', 1, {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 2,
      }),
    ]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });

    const view = computeSessionContextView(stats, conversation, null, null);

    expect(view.injections.map((i) => (i as unknown as { id: string }).id)).toEqual(['a', 'b']);
    expect(view.totalTokens).toBe(117);
  });

  it('uses the selected phase when it exists', () => {
    const conversation = conversationOf([aiItem('g1', 0), aiItem('g2', 1)]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });
    const phaseInfo = {
      phases: [{ phaseNumber: 1, lastAIGroupId: 'g1' }],
    } as unknown as ContextPhaseInfo;

    const view = computeSessionContextView(stats, conversation, phaseInfo, 1);

    expect(view.injections).toHaveLength(1);
    expect(view.totalTokens).toBeUndefined();
  });

  it('falls back to the last AI group when the selected phase is not found', () => {
    const conversation = conversationOf([aiItem('g1', 0), aiItem('g2', 1)]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });
    const phaseInfo = { phases: [] } as unknown as ContextPhaseInfo;

    expect(computeSessionContextView(stats, conversation, phaseInfo, 7).injections).toHaveLength(2);
  });

  it('returns nothing when there is no AI group', () => {
    const conversation = conversationOf([{ type: 'user', group: { id: 'u1' } }]);
    expect(computeSessionContextView(statsOf({}), conversation, null, null)).toEqual({
      injections: [],
      totalTokens: undefined,
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `corepack pnpm vitest run test/renderer/utils/sessionContextView.test.ts`
Expected: FAIL, cannot resolve `sessionContextView`.

- [ ] **Step 3: Write the implementation**

`src/renderer/utils/sessionContextView.ts`. This is the body of the `allContextInjections` `useMemo` in `ChatHistory.tsx` (around lines 137-191), moved unchanged:

```ts
/**
 * Computes what the Context section shows for a tab: the accumulated context
 * injections at the selected phase (or the latest AI group) and that group's
 * total token usage.
 */

import type {
  ContextInjection,
  ContextPhaseInfo,
  ContextStats,
} from '@renderer/types/contextInjection';
import type { SessionConversation } from '@renderer/types/groups';

export interface SessionContextView {
  injections: ContextInjection[];
  totalTokens: number | undefined;
}

const EMPTY_VIEW: SessionContextView = { injections: [], totalTokens: undefined };

export function computeSessionContextView(
  stats: Map<string, ContextStats> | null,
  conversation: SessionConversation | null,
  phaseInfo: ContextPhaseInfo | null,
  selectedPhase: number | null
): SessionContextView {
  if (!stats || !conversation?.items.length) return EMPTY_VIEW;

  let targetAiGroupId: string | undefined;
  if (selectedPhase !== null && phaseInfo) {
    const phase = phaseInfo.phases.find((p) => p.phaseNumber === selectedPhase);
    if (phase) targetAiGroupId = phase.lastAIGroupId;
  }

  if (!targetAiGroupId) {
    const lastAiItem = [...conversation.items].reverse().find((item) => item.type === 'ai');
    if (lastAiItem?.type !== 'ai') return EMPTY_VIEW;
    targetAiGroupId = lastAiItem.group.id;
  }

  const injections = stats.get(targetAiGroupId)?.accumulatedInjections ?? [];

  let totalTokens: number | undefined;
  const targetItem = conversation.items.find(
    (item) => item.type === 'ai' && item.group.id === targetAiGroupId
  );
  if (targetItem?.type === 'ai') {
    const responses = targetItem.group.responses || [];
    for (let i = responses.length - 1; i >= 0; i--) {
      const msg = responses[i];
      if (msg.type === 'assistant' && msg.usage) {
        const usage = msg.usage;
        totalTokens =
          (usage.input_tokens ?? 0) +
          (usage.output_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0);
        break;
      }
    }
  }

  return { injections, totalTokens };
}
```

`src/renderer/hooks/useSessionContextInjections.ts`:

```ts
/**
 * Context data for one session tab, for the right panel's Context section.
 */

import { useCallback, useMemo } from 'react';

import { useStore } from '@renderer/store';
import { computeSessionContextView } from '@renderer/utils/sessionContextView';
import { useShallow } from 'zustand/react/shallow';

import type { ContextInjection, ContextPhaseInfo } from '@renderer/types/contextInjection';

export interface SessionContextInjections {
  injections: ContextInjection[];
  totalTokens: number | undefined;
  phaseInfo: ContextPhaseInfo | null;
  selectedPhase: number | null;
  setSelectedPhase: (phase: number | null) => void;
  projectRoot: string | undefined;
}

export function useSessionContextInjections(tabId: string): SessionContextInjections {
  const { conversation, sessionContextStats, sessionPhaseInfo, projectRoot, selectedPhase, setPhaseForTab } =
    useStore(
      useShallow((s) => {
        const td = s.tabSessionData[tabId];
        return {
          conversation: td?.conversation ?? s.conversation,
          sessionContextStats: td?.sessionContextStats ?? s.sessionContextStats,
          sessionPhaseInfo: td?.sessionPhaseInfo ?? s.sessionPhaseInfo,
          projectRoot: (td?.sessionDetail ?? s.sessionDetail)?.session?.projectPath,
          selectedPhase: s.tabUIStates.get(tabId)?.selectedContextPhase ?? null,
          setPhaseForTab: s.setSelectedContextPhaseForTab,
        };
      })
    );

  const view = useMemo(
    () => computeSessionContextView(sessionContextStats, conversation, sessionPhaseInfo, selectedPhase),
    [sessionContextStats, conversation, sessionPhaseInfo, selectedPhase]
  );

  const setSelectedPhase = useCallback(
    (phase: number | null) => setPhaseForTab(tabId, phase),
    [setPhaseForTab, tabId]
  );

  return {
    injections: view.injections,
    totalTokens: view.totalTokens,
    phaseInfo: sessionPhaseInfo,
    selectedPhase,
    setSelectedPhase,
    projectRoot,
  };
}
```

If `s.tabSessionData` is typed so that indexing needs a different form, or `sessionDetail.session.projectPath` has a different path, match what `ChatHistory.tsx` does today (lines ~85-96 and the `projectRoot` prop it passes to `SessionContextPanel`).

- [ ] **Step 4: Run test to verify it passes**

Run: `corepack pnpm vitest run test/renderer/utils/sessionContextView.test.ts`
Expected: 5 passed.

- [ ] **Step 5: Lint, typecheck, commit**

```bash
corepack pnpm exec eslint src/renderer/utils/sessionContextView.ts src/renderer/hooks/useSessionContextInjections.ts
corepack pnpm typecheck
git add src/renderer/utils/sessionContextView.ts src/renderer/hooks/useSessionContextInjections.ts test/renderer/utils/sessionContextView.test.ts
git commit -m "feat: context view calculation and hook for the right panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Store: navigation requests and the Context section key

**Files:**
- Modify: `src/renderer/store/slices/tabUISlice.ts`
- Modify: `src/renderer/store/slices/uiSlice.ts`
- Test: `test/renderer/store/tabUISlice.test.ts`, `test/renderer/store/uiSlice.test.ts`

**Interfaces:**
- Produces (from `tabUISlice.ts`):
  - `export type ContextNavTarget = { kind: 'turn'; turnIndex: number } | { kind: 'tool'; turnIndex: number; toolUseId: string } | { kind: 'userGroup'; turnIndex: number }`
  - `export type ContextNavRequest = ContextNavTarget & { id: string }`
  - `TabUIState.contextNavRequest?: ContextNavRequest`
  - `requestContextNavigation(tabId: string, target: ContextNavTarget): void`
  - `consumeContextNavRequest(tabId: string, id: string): void`
- Produces (from `uiSlice.ts`): `export const CONTEXT_SECTION_KEY = 'context'`

- [ ] **Step 1: Write the failing tests**

Append to `test/renderer/store/tabUISlice.test.ts`, inside the top-level `describe` (reuse its `store` from `beforeEach`):

```ts
  describe('Context navigation requests', () => {
    it('stores a request with a fresh id each time', () => {
      store.getState().requestContextNavigation('tab-1', { kind: 'turn', turnIndex: 3 });
      const first = store.getState().tabUIStates.get('tab-1')?.contextNavRequest;
      expect(first).toMatchObject({ kind: 'turn', turnIndex: 3 });
      expect(typeof first?.id).toBe('string');

      store.getState().requestContextNavigation('tab-1', { kind: 'turn', turnIndex: 3 });
      const second = store.getState().tabUIStates.get('tab-1')?.contextNavRequest;
      expect(second?.id).not.toBe(first?.id);
    });

    it('consumes only a matching id', () => {
      store.getState().requestContextNavigation('tab-1', {
        kind: 'tool',
        turnIndex: 1,
        toolUseId: 'tu-1',
      });
      const id = store.getState().tabUIStates.get('tab-1')?.contextNavRequest?.id ?? '';

      store.getState().consumeContextNavRequest('tab-1', 'other');
      expect(store.getState().tabUIStates.get('tab-1')?.contextNavRequest?.id).toBe(id);

      store.getState().consumeContextNavRequest('tab-1', id);
      expect(store.getState().tabUIStates.get('tab-1')?.contextNavRequest).toBeUndefined();
    });

    it('keeps requests per tab and drops them on cleanup', () => {
      store.getState().requestContextNavigation('tab-1', { kind: 'userGroup', turnIndex: 2 });
      expect(store.getState().tabUIStates.get('tab-2')?.contextNavRequest).toBeUndefined();

      store.getState().cleanupTabUIState('tab-1');
      expect(store.getState().tabUIStates.get('tab-1')).toBeUndefined();
    });
  });
```

Append to `test/renderer/store/uiSlice.test.ts` (add `CONTEXT_SECTION_KEY` to the existing `uiSlice` import):

```ts
describe('uiSlice Context section', () => {
  let store: TestStore;

  beforeEach(() => {
    installMockElectronAPI();
    store = createTestStore();
  });

  it('starts collapsed', () => {
    expect(store.getState().rightPanelCollapsedSections[CONTEXT_SECTION_KEY]).toBe(true);
  });

  it('reveal opens the panel and expands the section', () => {
    store.setState({ rightPanelCollapsed: true });
    store.getState().revealRightPanelSections([CONTEXT_SECTION_KEY]);
    expect(store.getState().rightPanelCollapsed).toBe(false);
    expect(store.getState().rightPanelCollapsedSections[CONTEXT_SECTION_KEY]).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `corepack pnpm vitest run test/renderer/store/tabUISlice.test.ts test/renderer/store/uiSlice.test.ts`
Expected: FAIL (`requestContextNavigation` is not a function; `CONTEXT_SECTION_KEY` undefined).

- [ ] **Step 3: Implement**

In `tabUISlice.ts`:
- Add `import { generateUUID } from '@renderer/utils/stringUtils';` above the existing type imports.
- Export the two types from the Interfaces block above the `TabUIState` interface.
- Add to `TabUIState`, after `selectedContextPhase`:

```ts
  /** Pending jump from the right panel's Context section, consumed by ChatHistory */
  contextNavRequest?: ContextNavRequest;
```

- Add to the `TabUISlice` interface, after `setSelectedContextPhaseForTab`:

```ts
  /** Ask this tab's chat to jump to a turn, tool or user message */
  requestContextNavigation: (tabId: string, target: ContextNavTarget) => void;
  /** Clear the tab's request if its id matches */
  consumeContextNavRequest: (tabId: string, id: string) => void;
```

- Add to the slice creator, after `setSelectedContextPhaseForTab`:

```ts
  requestContextNavigation: (tabId: string, target: ContextNavTarget) => {
    const newMap = new Map(get().tabUIStates);
    const tabState = newMap.get(tabId) ?? createDefaultTabUIState();
    newMap.set(tabId, { ...tabState, contextNavRequest: { ...target, id: generateUUID() } });
    set({ tabUIStates: newMap });
  },

  consumeContextNavRequest: (tabId: string, id: string) => {
    const tabState = get().tabUIStates.get(tabId);
    if (tabState?.contextNavRequest?.id !== id) return;
    const newMap = new Map(get().tabUIStates);
    newMap.set(tabId, { ...tabState, contextNavRequest: undefined });
    set({ tabUIStates: newMap });
  },
```

In `uiSlice.ts`:
- Next to `FILE_SECTION_KEY`, add:

```ts
/** Right panel section key for the session Context view */
export const CONTEXT_SECTION_KEY = 'context';
```

- Change the initial state `rightPanelCollapsedSections: {},` to:

```ts
  rightPanelCollapsedSections: { [CONTEXT_SECTION_KEY]: true },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `corepack pnpm vitest run test/renderer/store/tabUISlice.test.ts test/renderer/store/uiSlice.test.ts test/renderer/store/agentSlice.test.ts`
Expected: all pass.

- [ ] **Step 5: Lint, typecheck, commit**

```bash
corepack pnpm exec eslint src/renderer/store/slices/tabUISlice.ts src/renderer/store/slices/uiSlice.ts
corepack pnpm typecheck
git add src/renderer/store/slices/tabUISlice.ts src/renderer/store/slices/uiSlice.ts test/renderer/store/tabUISlice.test.ts test/renderer/store/uiSlice.test.ts
git commit -m "feat: context navigation requests and a collapsed Context section key

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Context section in the right panel, and `/context`

**Files:**
- Create: `src/renderer/components/layout/ContextSection.tsx`
- Modify: `src/renderer/components/layout/RightPanel.tsx`
- Modify: `src/renderer/components/chat/SessionContextPanel/index.tsx`
- Modify: `src/renderer/components/chat/PromptComposer.tsx`

**Interfaces:**
- Consumes: `useSessionContextInjections` (Task 1); `requestContextNavigation`, `CONTEXT_SECTION_KEY` (Task 2); `RightPanelSection` props `title, detail, icon, collapsed, onToggle, children`; `SessionContextPanel` props `injections, projectRoot, onNavigateToTurn, onNavigateToTool, onNavigateToUserGroup, totalSessionTokens, phaseInfo, selectedPhase, onPhaseChange` (`onClose` is optional and is not passed).
- Produces: `ContextSection({ tabId, collapsed, onToggle })`.

No unit test: the repo has no React Testing Library. Checked by typecheck, lint and the manual run in Task 6.

- [ ] **Step 1: Create `ContextSection.tsx`**

```tsx
/**
 * Right panel section showing the session's visible context.
 */

import { useCallback } from 'react';

import { useSessionContextInjections } from '@renderer/hooks/useSessionContextInjections';
import { useStore } from '@renderer/store';
import { Layers } from 'lucide-react';

import { SessionContextPanel } from '../chat/SessionContextPanel/index';

import { RightPanelSection } from './RightPanelSection';

interface ContextSectionProps {
  tabId: string;
  collapsed: boolean;
  onToggle: () => void;
}

export const ContextSection = ({
  tabId,
  collapsed,
  onToggle,
}: Readonly<ContextSectionProps>): React.JSX.Element | null => {
  const { injections, totalTokens, phaseInfo, selectedPhase, setSelectedPhase, projectRoot } =
    useSessionContextInjections(tabId);
  const requestContextNavigation = useStore((s) => s.requestContextNavigation);

  const onNavigateToTurn = useCallback(
    (turnIndex: number) => requestContextNavigation(tabId, { kind: 'turn', turnIndex }),
    [requestContextNavigation, tabId]
  );
  const onNavigateToTool = useCallback(
    (turnIndex: number, toolUseId: string) =>
      requestContextNavigation(tabId, { kind: 'tool', turnIndex, toolUseId }),
    [requestContextNavigation, tabId]
  );
  const onNavigateToUserGroup = useCallback(
    (turnIndex: number) => requestContextNavigation(tabId, { kind: 'userGroup', turnIndex }),
    [requestContextNavigation, tabId]
  );

  if (injections.length === 0) return null;
  const count = injections.length;

  return (
    <RightPanelSection
      title="Context"
      detail={`${count} ${count === 1 ? 'item' : 'items'}`}
      icon={<Layers className="size-3.5 shrink-0" />}
      collapsed={collapsed}
      onToggle={onToggle}
    >
      <SessionContextPanel
        injections={injections}
        projectRoot={projectRoot}
        onNavigateToTurn={onNavigateToTurn}
        onNavigateToTool={onNavigateToTool}
        onNavigateToUserGroup={onNavigateToUserGroup}
        totalSessionTokens={totalTokens}
        phaseInfo={phaseInfo ?? undefined}
        selectedPhase={selectedPhase}
        onPhaseChange={setSelectedPhase}
      />
    </RightPanelSection>
  );
};
```

- [ ] **Step 2: Render it in `RightPanel.tsx`**

- Add `CONTEXT_SECTION_KEY` to the `@renderer/store/slices/uiSlice` import, and `import { ContextSection } from './ContextSection';` next to the `RightPanelSection` import.
- Directly after the `{openFile && activeTabId && ( <FileViewerSection ... /> )}` block, add:

```tsx
      {activeTabId && (
        <ContextSection
          key={activeTabId}
          tabId={activeTabId}
          collapsed={!!collapsedSections[CONTEXT_SECTION_KEY]}
          onToggle={() => toggleSection(CONTEXT_SECTION_KEY)}
        />
      )}
```

`activeTabId` is already non-null only for session tabs, local or SSH.

- [ ] **Step 3: Drop the panel's left border**

In `src/renderer/components/chat/SessionContextPanel/index.tsx`, in the root `<div className="flex h-full flex-col" style={{ ... }}>`, delete the line `borderLeft: \`1px solid ${COLOR_BORDER}\`,`. If `COLOR_BORDER` becomes unused in that file, remove its import.

- [ ] **Step 4: Point `/context` at the section in `PromptComposer.tsx`**

- Add `import { CONTEXT_SECTION_KEY } from '@renderer/store/slices/uiSlice';` with the other `@renderer` imports.
- In the `useStore(useShallow(...))` block, replace `setContextPanelVisibleForTab` (destructure and selector) with `revealRightPanelSections` / `revealRightPanelSections: s.revealRightPanelSections`.
- In `runNativeCommand`, replace `else if (name === 'context') setContextPanelVisibleForTab(tabId, true);` with `else if (name === 'context') revealRightPanelSections([CONTEXT_SECTION_KEY]);` and update the dependency array: replace `setContextPanelVisibleForTab, tabId` with `revealRightPanelSections`. Keep `tabId` in the array only if the callback still uses it.

- [ ] **Step 5: Lint, typecheck, test, commit**

```bash
corepack pnpm exec eslint src/renderer/components/layout/ContextSection.tsx src/renderer/components/layout/RightPanel.tsx src/renderer/components/chat/SessionContextPanel/index.tsx src/renderer/components/chat/PromptComposer.tsx
corepack pnpm typecheck
corepack pnpm test
git add src/renderer/components/layout/ContextSection.tsx src/renderer/components/layout/RightPanel.tsx src/renderer/components/chat/SessionContextPanel/index.tsx src/renderer/components/chat/PromptComposer.tsx
git commit -m "feat: Context section in the right panel, opened by /context

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Chat consumes navigation requests; button and sidebar removed

**Files:**
- Modify: `src/renderer/components/chat/ChatHistory.tsx`

**Interfaces:**
- Consumes: `TabUIState.contextNavRequest`, `consumeContextNavRequest` (Task 2); the existing `handleNavigateToTurn(turnIndex)`, `handleNavigateToTool(turnIndex, toolUseId)`, `handleNavigateToUserGroup(turnIndex)` in `ChatHistory.tsx`.

- [ ] **Step 1: Consume requests**

After the `handleNavigateToTool` `useCallback` (around line 520-560), add:

```tsx
  // Jumps requested from the right panel's Context section
  const contextNavRequest = useStore((s) =>
    effectiveTabId ? s.tabUIStates.get(effectiveTabId)?.contextNavRequest : undefined
  );
  const consumeContextNavRequest = useStore((s) => s.consumeContextNavRequest);

  useEffect(() => {
    if (!contextNavRequest || !effectiveTabId || !conversation) return;
    consumeContextNavRequest(effectiveTabId, contextNavRequest.id);
    if (contextNavRequest.kind === 'turn') handleNavigateToTurn(contextNavRequest.turnIndex);
    else if (contextNavRequest.kind === 'tool')
      handleNavigateToTool(contextNavRequest.turnIndex, contextNavRequest.toolUseId);
    else handleNavigateToUserGroup(contextNavRequest.turnIndex);
  }, [
    contextNavRequest,
    effectiveTabId,
    conversation,
    consumeContextNavRequest,
    handleNavigateToTurn,
    handleNavigateToTool,
    handleNavigateToUserGroup,
  ]);
```

The request waits while `conversation` is not loaded, and is consumed before the handler runs, so a missing target never fires twice.

- [ ] **Step 2: Remove the button, the sidebar and their workarounds**

In `ChatHistory.tsx`, remove:
- `import { SessionContextPanel } from './SessionContextPanel/index';`
- `CONTEXT_PANEL_WIDTH_PX` and its comment.
- `isContextPanelVisible`, `setContextPanelVisible`, `selectedContextPhase`, `setSelectedContextPhase` from the `useTabUI()` destructure.
- The `allContextInjections` / `lastAiGroupTotalTokens` `useMemo`, and the `ContextInjection` type import if unused.
- `sessionContextStats` and `sessionPhaseInfo` from the `tabData` destructure (and the selector) if nothing else uses them.
- `isContextButtonHovered` state and its comment.
- `STICKY_BUTTON_OFFSET` and its comment. Pass `stickyOffset: 0` to `useTabNavigationController`. In the scroll helper around line 745, delete the `STICKY_BUTTON_OFFSET -` term and drop it from that callback's dependency array.
- The whole `{/* Sticky Context button */}` block.
- The `marginTop: allContextInjections.length > 0 ? '-2rem' : 0,` style line.
- In the scroll-to-bottom button's style, replace the conditional `right:` with `right: '1rem',`.
- The whole `{/* Context panel sidebar */}` block.

Keep `handleNavigateToTurn`, `handleNavigateToTool`, `handleNavigateToUserGroup`: they now serve the request effect.

- [ ] **Step 3: Lint, typecheck, test, commit**

```bash
corepack pnpm exec eslint src/renderer/components/chat/ChatHistory.tsx
corepack pnpm typecheck
corepack pnpm test
git add src/renderer/components/chat/ChatHistory.tsx
git commit -m "feat: chat jumps on Context section requests; remove the floating Context button and sidebar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Remove the per-tab `showContextPanel` state; docs

**Files:**
- Modify: `src/renderer/store/slices/tabUISlice.ts`, `src/renderer/hooks/useTabUI.ts`, `src/renderer/types/tabs.ts`, `src/renderer/store/slices/tabSlice.ts`
- Modify: `test/renderer/store/tabUISlice.test.ts`, `test/renderer/store/tabSlice.test.ts`
- Modify: `CLAUDE.md`, `src/renderer/components/CLAUDE.md`

- [ ] **Step 1: Remove the state and actions**

- `tabUISlice.ts`: remove `showContextPanel` from `TabUIState` and from `createDefaultTabUIState()`; remove `setContextPanelVisibleForTab` and `isContextPanelVisibleForTab` from the interface and the slice creator (and the "Context Panel Visibility" comment header); remove "Context panel visibility" from the file's header comment.
- `useTabUI.ts`: remove `isContextPanelVisible` and `setContextPanelVisible` from the return type, the hook body and the return object; remove `setContextPanelVisibleForTab` from the store selector; update the comment at line 8 to name a getter that still exists (for example `isAIGroupExpandedForTab`).
- `types/tabs.ts`: remove `showContextPanel?: boolean;` and its comment.
- `tabSlice.ts`: remove `setTabContextPanelVisible` from the interface and the slice creator.

- [ ] **Step 2: Update tests**

- `test/renderer/store/tabUISlice.test.ts`:
  - Delete the `expect(tabState?.showContextPanel).toBe(false);` assertion.
  - Delete the `describe('Context panel visibility - per-tab isolation', ...)` block.
  - Delete the `setContextPanelVisibleForTab` / `isContextPanelVisibleForTab` lines in the cleanup tests (around lines 306, 311, 351, 361-362) and the `isContextPanelVisibleForTab('nonexistent')` assertion (around line 379). Keep the rest of each test.
- `test/renderer/store/tabSlice.test.ts`: delete the `describe('setTabContextPanelVisible', ...)` block.

- [ ] **Step 3: Confirm nothing references the removed names**

Run: `grep -rn "showContextPanel\|ContextPanelVisible\|setTabContextPanelVisible\|CONTEXT_PANEL_WIDTH" src test`
Expected: no output.

- [ ] **Step 4: Docs**

- Root `CLAUDE.md`, "Visible Context Tracking", the **Display surfaces** line: change `SessionContextPanel` (full panel) to `SessionContextPanel` (full panel, shown in the right panel's Context section via `ContextSection`).
- `src/renderer/components/CLAUDE.md`: wherever `SessionContextPanel` is described as a sidebar in the chat, say it renders in the right panel's Context section (`layout/ContextSection.tsx`). Add `ContextSection` to any list of `layout/` components there.

- [ ] **Step 5: Lint, typecheck, test, commit**

```bash
corepack pnpm exec eslint src/renderer/store/slices/tabUISlice.ts src/renderer/hooks/useTabUI.ts src/renderer/types/tabs.ts src/renderer/store/slices/tabSlice.ts
corepack pnpm typecheck
corepack pnpm test
git add -A src test CLAUDE.md
git commit -m "refactor: remove per-tab context panel visibility

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Manual check in the app

Run `corepack pnpm dev` and open a session with context items. Confirm each item:

- [ ] No floating "Context (N)" button; no gap at the top of the chat.
- [ ] The right panel shows **Context** with `N items` after File and before plugin panes, collapsed at first.
- [ ] Expand and collapse work; the state holds when switching tabs.
- [ ] With the right panel closed, `/context` opens it and expands Context.
- [ ] Clicking a turn, a tool, and a user message in the panel scrolls the chat to it and highlights it. Clicking the same item twice jumps twice.
- [ ] The phase picker changes the list, and the selection is per tab.
- [ ] Split panes: a click jumps in the pane that holds the active tab.
- [ ] The "Bottom" button sits at the right edge.
- [ ] At the narrowest right panel width the Context section wraps cleanly.
- [ ] An SSH session (if available) shows the section.
