# Prompt Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user queue prompts while Claude is running (sent one per finished run), or send a prompt now to steer the running turn.

**Architecture:** The queue lives per session in the renderer's Zustand `agentSlice`. A `running → idle` status change sends the next queued prompt through the existing `agentSendPrompt`. Errors, interrupts and failed sends pause the queue. The main process changes in one place (Task 0): it stays `running` while the CLI reports more queued turns, so a mid-turn "send now" can't cause an early idle. A new `PromptQueue` component shows the queue above the composer.

**Tech Stack:** Electron 28, React 18, TypeScript 5, Zustand 4, Tailwind 3, Vitest (happy-dom), lucide-react icons.

**Spec:** `docs/superpowers/specs/2026-12-10-prompt-queue-design.md`

## Global Constraints

- Use pnpm. `pnpm` may not be on PATH in this shell, so use `corepack pnpm <script>` (for example `corepack pnpm vitest run <file>`).
- Import order: external packages, then path aliases (`@renderer/*`, `@shared/*`), then relative imports.
- Renderer utils, hooks and types have no barrel exports. Import directly from the file.
- Style with theme CSS variables only (`bg-surface-raised`, `text-text-secondary`, `border-border`, `--composer-accent`). No new theme tokens.
- The queue is in memory only. No persistence.
- Commands caught by `runNativeCommand` in `PromptComposer.tsx` are never queued.
- `runningElsewhere` blocks both queueing and sending.
- Every commit message ends with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Work on branch `feat/prompt-queue` (already checked out).

## File Map

| File | Change |
|---|---|
| `src/renderer/store/slices/agentSlice.ts` | Queue state, queue actions, drain logic, interrupt flag |
| `test/renderer/store/agentQueue.test.ts` | New. Queue slice tests |
| `src/renderer/store/slices/sessionSlice.ts` | `deleteSession` drops the session's `agentSessions` entry |
| `test/renderer/store/sessionSlice.test.ts` | One new test for that |
| `src/renderer/components/chat/PromptQueue.tsx` | New. Queue list UI |
| `src/renderer/components/chat/PromptComposer.tsx` | Enter queues while running, Cmd+Enter / Send now steers, renders `PromptQueue` |

---

### Task 0: Stay "running" while the CLI has more turns queued

**Why:** "Send now" pushes a prompt into the running session. The CLI may fold it into the current turn, or run it as its own turn with its own `result`. Today every `result` sets the runner to `idle` (`AgentSessionManager.ts`, the `msg.type === 'result'` branch of `handleMessage`). If the steer gets its own turn, the app shows idle while the CLI is still working, and the renderer queue would send the next prompt too early. The SDK's result message carries `queued_turn_count` (`sdk.d.ts`): "Greater than 0 means at least one more user turn (and result) follows without further input". Stay `running` in that case.

**Files:**
- Modify: `src/main/services/agent/AgentSessionManager.ts` (the `if (msg.type === 'result')` block in `handleMessage`)
- Modify: `test/main/services/agent/AgentSessionManager.test.ts`

**Interfaces:**
- Produces: a `result` with `queued_turn_count > 0` and no failure does not emit `idle`. The runner stays `running` until a result with `queued_turn_count` 0 or absent. Failures and interrupts behave as before.

- [ ] **Step 1: Write the failing test**

Add next to `it('goes idle on a successful result and reports failures', ...)`:

```ts
  it('stays running while the CLI reports more queued turns', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    await manager.sendPrompt(SESSION, CWD, { text: 'steer' });
    fake.calls[0].push({ type: 'result', subtype: 'success', queued_turn_count: 1 });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('running');

    fake.calls[0].push({ type: 'result', subtype: 'success', queued_turn_count: 0 });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('idle');
  });
```

If the fake's `push` is typed narrowly and rejects `queued_turn_count`, cast the message the way the other tests in this file do for extra fields (`as never` or the file's local helper type).

- [ ] **Step 2: Run it to check it fails**

Run: `corepack pnpm vitest run test/main/services/agent/AgentSessionManager.test.ts -t "more queued turns"`
Expected: FAIL. The state is `idle` after the first result.

- [ ] **Step 3: Implement**

In the `if (msg.type === 'result')` block, after `error` is computed and before `patch(runner, { interrupted: false, authError: false });`, add:

```ts
      // The CLI already holds more user turns (e.g. a prompt sent mid-turn); it keeps working.
      const moreQueued = (msg as { queued_turn_count?: number }).queued_turn_count ?? 0;
      if (!failed && !runner.interrupted && moreQueued > 0) return;
```

If `msg.queued_turn_count` type-checks directly on the SDK's result type, use it without the cast.

- [ ] **Step 4: Run the tests**

Run: `corepack pnpm vitest run test/main/services/agent/AgentSessionManager.test.ts`
Expected: all PASS.
Run: `corepack pnpm typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/main/services/agent/AgentSessionManager.ts test/main/services/agent/AgentSessionManager.test.ts
git commit -m "fix: stay running while the CLI has more turns queued

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 1: Queue state and editing actions

**Files:**
- Modify: `src/renderer/store/slices/agentSlice.ts`
- Modify: `src/renderer/components/chat/PromptComposer.tsx` (only the `EMPTY_STATE` constant, so typecheck passes)
- Create: `test/renderer/store/agentQueue.test.ts`

**Interfaces:**
- Produces (exported from `agentSlice.ts`):
  ```ts
  export interface QueuedImage extends AgentImageAttachment { id: string; url: string; name: string }
  export interface QueuedPrompt { id: string; text: string; images: QueuedImage[] }
  ```
  New fields on `AgentSessionState`: `queuedPrompts: QueuedPrompt[]`, `queuePaused: boolean`,
  `queueDraining: boolean`, `interruptRequested: boolean`, `lastCwd: string | null`.
  New actions on `AgentSlice`:
  ```ts
  agentQueuePrompt: (sessionId: string, cwd: string, prompt: { text: string; images: QueuedImage[] }) => void;
  agentRemoveQueued: (sessionId: string, id: string) => void;
  agentMoveQueued: (sessionId: string, id: string, direction: 'up' | 'down') => void;
  agentClearQueue: (sessionId: string) => void;
  ```
  `ComposerImage` (`src/renderer/components/chat/composerImages.ts`) has the same shape as `QueuedImage`, so composer images can be passed straight in.

In this task `agentQueuePrompt` only adds the item to the queue. Draining comes in Task 2.

- [ ] **Step 1: Write the failing tests**

Create `test/renderer/store/agentQueue.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestStore } from './storeTestUtils';

const agentMock = vi.hoisted(() => ({
  sendPrompt: vi.fn(),
  interrupt: vi.fn(),
  respondPermission: vi.fn(),
  getState: vi.fn(),
  closeSession: vi.fn(),
  notify: vi.fn(),
  onStatus: vi.fn(),
  onPermission: vi.fn(),
  onPermissionResolved: vi.fn(),
  onFocusSession: vi.fn(),
}));

vi.mock('@renderer/api', () => ({
  api: { agent: agentMock },
  isElectronMode: () => true,
}));

const SESSION = 's1';
const CWD = '/cwd';

type Store = ReturnType<typeof createTestStore>;

function queued(store: Store): string[] {
  return (store.getState().agentSessions[SESSION]?.queuedPrompts ?? []).map((p) => p.text);
}

function setRunning(store: Store): void {
  store.getState().agentHandleStatus({ sessionId: SESSION, state: 'running' });
}

describe('prompt queue: editing', () => {
  let store: Store;

  beforeEach(() => {
    vi.resetAllMocks();
    agentMock.sendPrompt.mockResolvedValue(undefined);
    store = createTestStore();
    setRunning(store);
  });

  it('adds prompts to the end and remembers the cwd', () => {
    const s = store.getState();
    s.agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    s.agentQueuePrompt(SESSION, CWD, { text: 'two', images: [] });
    expect(queued(store)).toEqual(['one', 'two']);
    expect(store.getState().agentSessions[SESSION]?.lastCwd).toBe(CWD);
    expect(agentMock.sendPrompt).not.toHaveBeenCalled();
  });

  it('gives each queued prompt a unique id', () => {
    const s = store.getState();
    s.agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    s.agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    const ids = store.getState().agentSessions[SESSION]!.queuedPrompts.map((p) => p.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('removes a prompt by id', () => {
    const s = store.getState();
    s.agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    s.agentQueuePrompt(SESSION, CWD, { text: 'two', images: [] });
    const [first] = store.getState().agentSessions[SESSION]!.queuedPrompts;
    store.getState().agentRemoveQueued(SESSION, first.id);
    expect(queued(store)).toEqual(['two']);
  });

  it('moves a prompt up and down, and does nothing at either end', () => {
    const s = store.getState();
    for (const text of ['a', 'b', 'c']) s.agentQueuePrompt(SESSION, CWD, { text, images: [] });
    const ids = () => store.getState().agentSessions[SESSION]!.queuedPrompts.map((p) => p.id);
    const [a, , c] = ids();

    store.getState().agentMoveQueued(SESSION, c, 'up');
    expect(queued(store)).toEqual(['a', 'c', 'b']);
    store.getState().agentMoveQueued(SESSION, a, 'down');
    expect(queued(store)).toEqual(['c', 'a', 'b']);
    store.getState().agentMoveQueued(SESSION, c, 'up');
    expect(queued(store)).toEqual(['c', 'a', 'b']);
    const last = ids()[2];
    store.getState().agentMoveQueued(SESSION, last, 'down');
    expect(queued(store)).toEqual(['c', 'a', 'b']);
  });

  it('clears the queue and unpauses it', () => {
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    store.setState((st) => ({
      agentSessions: {
        ...st.agentSessions,
        [SESSION]: { ...st.agentSessions[SESSION]!, queuePaused: true },
      },
    }));
    store.getState().agentClearQueue(SESSION);
    const session = store.getState().agentSessions[SESSION]!;
    expect(session.queuedPrompts).toEqual([]);
    expect(session.queuePaused).toBe(false);
  });
});
```

- [ ] **Step 2: Run the tests to check they fail**

Run: `corepack pnpm vitest run test/renderer/store/agentQueue.test.ts`
Expected: FAIL with `agentQueuePrompt is not a function` (or similar).

- [ ] **Step 3: Implement the state and actions**

In `src/renderer/store/slices/agentSlice.ts`:

1. Add `AgentImageAttachment` to the `@shared/types/api` type import (it is already exported there, and `ComposerImage` extends it).

2. After the `PendingPrompt` interface, add:

```ts
/** An image attached to a queued prompt; same shape as the composer's ComposerImage. */
export interface QueuedImage extends AgentImageAttachment {
  id: string;
  /** data: URL for the thumbnail */
  url: string;
  name: string;
}

/** A prompt waiting to be sent after the current run finishes. */
export interface QueuedPrompt {
  id: string;
  text: string;
  images: QueuedImage[];
}
```

3. Add to `AgentSessionState` (after `pluginRevision`):

```ts
  /** Prompts waiting for the current run to finish, sent one per finished run */
  queuedPrompts: QueuedPrompt[];
  /** Set after an error, an interrupt or a failed send; nothing drains until Resume */
  queuePaused: boolean;
  /** True while the queue is sending its next prompt (stops a double send) */
  queueDraining: boolean;
  /** Set by agentInterrupt so the next idle is known to be an interrupt, not a clean finish */
  interruptRequested: boolean;
  /** Last cwd a prompt was sent or queued with; used when draining */
  lastCwd: string | null;
```

4. Add to `AgentSlice` (after `agentReconcilePending`):

```ts
  /** Queue a prompt to send after the current run finishes */
  agentQueuePrompt: (
    sessionId: string,
    cwd: string,
    prompt: { text: string; images: QueuedImage[] }
  ) => void;
  agentRemoveQueued: (sessionId: string, id: string) => void;
  agentMoveQueued: (sessionId: string, id: string, direction: 'up' | 'down') => void;
  /** Empty the queue and unpause it */
  agentClearQueue: (sessionId: string) => void;
```

5. Next to `let pendingCounter = 0;` add `let queuedCounter = 0;`.

6. In `emptySession`, add after `pluginRevision: 0,`:

```ts
    queuedPrompts: [],
    queuePaused: false,
    queueDraining: false,
    interruptRequested: false,
    lastCwd: null,
```

7. Add the actions inside the returned object, after `agentReconcilePending`:

```ts
    agentQueuePrompt: (sessionId, cwd, prompt) => {
      const item: QueuedPrompt = {
        id: `queued-${++queuedCounter}`,
        text: prompt.text,
        images: prompt.images,
      };
      update(sessionId, (s) => ({ ...s, lastCwd: cwd, queuedPrompts: [...s.queuedPrompts, item] }));
    },

    agentRemoveQueued: (sessionId, id) => {
      update(sessionId, (s) => ({
        ...s,
        queuedPrompts: s.queuedPrompts.filter((p) => p.id !== id),
      }));
    },

    agentMoveQueued: (sessionId, id, direction) => {
      update(sessionId, (s) => {
        const from = s.queuedPrompts.findIndex((p) => p.id === id);
        const to = direction === 'up' ? from - 1 : from + 1;
        if (from < 0 || to < 0 || to >= s.queuedPrompts.length) return s;
        const next = [...s.queuedPrompts];
        [next[from], next[to]] = [next[to], next[from]];
        return { ...s, queuedPrompts: next };
      });
    },

    agentClearQueue: (sessionId) => {
      update(sessionId, (s) => ({ ...s, queuedPrompts: [], queuePaused: false }));
    },
```

8. In `src/renderer/components/chat/PromptComposer.tsx`, the `EMPTY_STATE` constant is typed `Omit<AgentSessionState, 'status'>`, so add the new fields after `pluginRevision: 0,`:

```ts
  queuedPrompts: [],
  queuePaused: false,
  queueDraining: false,
  interruptRequested: false,
  lastCwd: null,
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `corepack pnpm vitest run test/renderer/store/agentQueue.test.ts test/renderer/store/agentSlice.test.ts`
Expected: all PASS.
Run: `corepack pnpm typecheck`
Expected: no errors. If other files build `AgentSessionState` literals, add the same five fields there.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/store/slices/agentSlice.ts src/renderer/components/chat/PromptComposer.tsx test/renderer/store/agentQueue.test.ts
git commit -m "feat: per-session prompt queue state in the agent slice

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Drain, pause, resume and send now

**Files:**
- Modify: `src/renderer/store/slices/agentSlice.ts`
- Modify: `test/renderer/store/agentQueue.test.ts`

**Interfaces:**
- Consumes: Task 1's `QueuedPrompt`, the queue fields and the queue actions.
- Produces (new actions on `AgentSlice`):
  ```ts
  agentSendQueuedNow: (sessionId: string, cwd: string, id: string) => Promise<void>;
  agentResumeQueue: (sessionId: string, cwd: string) => void;
  ```
  Behavior changes:
  - `agentSendPrompt` sets `lastCwd` and clears `interruptRequested`.
  - `agentInterrupt` sets `interruptRequested` before calling the API.
  - `agentHandleStatus` drains or pauses (rules below).
  - `agentQueuePrompt` drains right away when the session is idle and not paused.

Rules for `agentHandleStatus`, using `prev = previous status.state` and `next = new status.state`:
- `prev === 'running' && next === 'idle'`:
  - If `interruptRequested`: clear it, and set `queuePaused = true` if the queue has items. Do not drain.
  - Otherwise drain one item.
- `next === 'error'`: set `queuePaused = true` if the queue has items. Clear `interruptRequested`.
- An idle → idle change never drains.

Draining one item (internal helper `drainNext`, not on the slice interface): return early unless the session exists, has items and a `lastCwd`, is not paused, is not already draining, is not `running`, and is not `runningElsewhere`. Then take the first item off, set `queueDraining = true`, `await get().agentSendPrompt(...)`, and set `queueDraining = false`. If the send fails, put the item back at the front and set `queuePaused = true`.

- [ ] **Step 1: Write the failing tests**

Append to `test/renderer/store/agentQueue.test.ts`:

```ts
function setIdle(store: Store): void {
  store.getState().agentHandleStatus({ sessionId: SESSION, state: 'idle' });
}

function session(store: Store) {
  return store.getState().agentSessions[SESSION]!;
}

/** Let pending promise callbacks (the async drain) run. */
async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

describe('prompt queue: draining', () => {
  let store: Store;

  beforeEach(() => {
    vi.resetAllMocks();
    agentMock.sendPrompt.mockResolvedValue(undefined);
    agentMock.interrupt.mockResolvedValue(undefined);
    store = createTestStore();
    setRunning(store);
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'one', images: [] });
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'two', images: [] });
  });

  it('sends exactly one queued prompt when a run finishes cleanly', async () => {
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
    expect(agentMock.sendPrompt).toHaveBeenCalledWith(SESSION, CWD, { text: 'one', images: [] });
    expect(queued(store)).toEqual(['two']);
  });

  it('sends the next one after the following run finishes', async () => {
    setIdle(store);
    await flush();
    setRunning(store);
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(2);
    expect(queued(store)).toEqual([]);
  });

  it('does not send again on repeated idle events', async () => {
    let release!: () => void;
    agentMock.sendPrompt.mockReturnValue(new Promise<void>((r) => (release = r)));
    setIdle(store);
    setIdle(store);
    release();
    await flush();
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
  });

  it('pauses instead of sending when the run errors', async () => {
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    await flush();
    expect(session(store).queuePaused).toBe(true);
    expect(agentMock.sendPrompt).not.toHaveBeenCalled();
    expect(queued(store)).toEqual(['one', 'two']);
  });

  it('pauses instead of sending when the run was interrupted', async () => {
    await store.getState().agentInterrupt(SESSION);
    setIdle(store);
    await flush();
    expect(session(store).queuePaused).toBe(true);
    expect(session(store).interruptRequested).toBe(false);
    expect(agentMock.sendPrompt).not.toHaveBeenCalled();
  });

  it('does not pause an empty queue on interrupt', async () => {
    store.getState().agentClearQueue(SESSION);
    await store.getState().agentInterrupt(SESSION);
    setIdle(store);
    await flush();
    expect(session(store).queuePaused).toBe(false);
  });

  it('does not drain while paused, and drains again on resume', async () => {
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    setRunning(store);
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).not.toHaveBeenCalled();

    store.getState().agentResumeQueue(SESSION, CWD);
    await flush();
    expect(session(store).queuePaused).toBe(false);
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
    expect(queued(store)).toEqual(['two']);
  });

  it('puts a failed prompt back at the front and pauses', async () => {
    agentMock.sendPrompt.mockRejectedValue(new Error('nope'));
    setIdle(store);
    await flush();
    expect(queued(store)).toEqual(['one', 'two']);
    expect(session(store).queuePaused).toBe(true);
    expect(session(store).queueDraining).toBe(false);
    expect(session(store).sendError).toBe('nope');
  });

  it('sends right away when queueing while idle and not paused', async () => {
    store.getState().agentClearQueue(SESSION);
    setIdle(store);
    await flush();
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'now', images: [] });
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledWith(SESSION, CWD, { text: 'now', images: [] });
    expect(queued(store)).toEqual([]);
  });

  it('sends only mediaType and data for queued images', async () => {
    store.getState().agentClearQueue(SESSION);
    store.getState().agentQueuePrompt(SESSION, CWD, {
      text: 'pic',
      images: [{ id: 'i1', url: 'data:x', name: 'a.png', mediaType: 'image/png', data: 'AAA' }],
    });
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledWith(SESSION, CWD, {
      text: 'pic',
      images: [{ mediaType: 'image/png', data: 'AAA' }],
    });
  });
});

describe('prompt queue: send now', () => {
  let store: Store;

  beforeEach(() => {
    vi.resetAllMocks();
    store = createTestStore();
    setRunning(store);
    for (const text of ['a', 'b', 'c']) {
      store.getState().agentQueuePrompt(SESSION, CWD, { text, images: [] });
    }
  });

  it('removes the prompt and sends it into the running session', async () => {
    agentMock.sendPrompt.mockResolvedValue(undefined);
    const id = session(store).queuedPrompts[1].id;
    await store.getState().agentSendQueuedNow(SESSION, CWD, id);
    expect(agentMock.sendPrompt).toHaveBeenCalledWith(SESSION, CWD, { text: 'b', images: [] });
    expect(queued(store)).toEqual(['a', 'c']);
  });

  it('puts the prompt back in its place when the send fails', async () => {
    agentMock.sendPrompt.mockRejectedValue(new Error('nope'));
    const id = session(store).queuedPrompts[1].id;
    await store.getState().agentSendQueuedNow(SESSION, CWD, id);
    expect(queued(store)).toEqual(['a', 'b', 'c']);
  });
});
```

- [ ] **Step 2: Run the tests to check they fail**

Run: `corepack pnpm vitest run test/renderer/store/agentQueue.test.ts`
Expected: the new draining and send-now tests FAIL. The Task 1 tests still PASS.

- [ ] **Step 3: Implement**

In `src/renderer/store/slices/agentSlice.ts`:

1. Add to the `AgentSlice` interface, after `agentClearQueue`:

```ts
  /** Send a queued prompt now, into the running turn if there is one */
  agentSendQueuedNow: (sessionId: string, cwd: string, id: string) => Promise<void>;
  /** Unpause the queue and send the next prompt if the session is idle */
  agentResumeQueue: (sessionId: string, cwd: string) => void;
```

2. Add a module-level helper next to `errorMessage`:

```ts
function toPromptInput(item: QueuedPrompt): AgentPromptInput {
  return {
    text: item.text,
    images: item.images.map(({ mediaType, data }) => ({ mediaType, data })),
  };
}
```

3. Inside `createAgentSlice`, after the `update` helper, add `drainNext`:

```ts
  /** Send the first queued prompt if the session is idle and the queue may run. */
  const drainNext = async (sessionId: string): Promise<void> => {
    const s = get().agentSessions[sessionId];
    if (
      !s ||
      s.queuedPrompts.length === 0 ||
      !s.lastCwd ||
      s.queuePaused ||
      s.queueDraining ||
      s.status.state === 'running' ||
      s.status.runningElsewhere
    ) {
      return;
    }
    const [item] = s.queuedPrompts;
    const cwd = s.lastCwd;
    update(sessionId, (x) => ({
      ...x,
      queueDraining: true,
      queuedPrompts: x.queuedPrompts.filter((p) => p.id !== item.id),
    }));
    const ok = await get().agentSendPrompt(sessionId, cwd, toPromptInput(item));
    update(sessionId, (x) =>
      ok
        ? { ...x, queueDraining: false }
        : {
            ...x,
            queueDraining: false,
            queuePaused: true,
            queuedPrompts: [item, ...x.queuedPrompts],
          }
    );
  };
```

4. In `agentSendPrompt`, change the first `update` call to also set `lastCwd` and clear `interruptRequested`:

```ts
      update(sessionId, (s) => ({
        ...s,
        pendingPrompts: [...s.pendingPrompts, prompt],
        sendError: null,
        lastCwd: cwd,
        interruptRequested: false,
      }));
```

5. Replace `agentInterrupt`:

```ts
    agentInterrupt: async (sessionId) => {
      update(sessionId, (s) => ({ ...s, interruptRequested: true }));
      await api.agent?.interrupt(sessionId);
    },
```

6. Replace the `update(sessionId, ...)` block at the top of `agentHandleStatus` (keep the existing `if (status.state === 'idle') { setTimeout... }` block after it unchanged):

```ts
    agentHandleStatus: (status) => {
      const { sessionId } = status;
      const prev = get().agentSessions[sessionId];
      const finished = prev?.status.state === 'running' && status.state === 'idle';
      // An error, or the idle that follows an interrupt, pauses a non-empty queue.
      const halted = status.state === 'error' || (finished && !!prev?.interruptRequested);
      update(sessionId, (s) => ({
        ...s,
        status,
        pendingPrompts: status.state === 'error' ? [] : s.pendingPrompts,
        ...(halted
          ? { interruptRequested: false, queuePaused: s.queuePaused || s.queuedPrompts.length > 0 }
          : {}),
      }));
      if (status.state === 'idle') {
        // ...existing grace-period setTimeout block, unchanged...
      }
      // After the grace block: its cutoff must be taken before the drained prompt's bubble
      // is created, or that bubble could share the cutoff millisecond and be dropped.
      if (finished && !halted) void drainNext(sessionId);
    },
```

7. Change `agentQueuePrompt` (from Task 1) to drain after adding the item:

```ts
    agentQueuePrompt: (sessionId, cwd, prompt) => {
      const item: QueuedPrompt = {
        id: `queued-${++queuedCounter}`,
        text: prompt.text,
        images: prompt.images,
      };
      update(sessionId, (s) => ({ ...s, lastCwd: cwd, queuedPrompts: [...s.queuedPrompts, item] }));
      // The run may have finished between the composer's check and this call.
      void drainNext(sessionId);
    },
```

`drainNext` returns early while the status is `running`, so this only sends when the session is idle.

8. Add the two new actions after `agentClearQueue`:

```ts
    agentSendQueuedNow: async (sessionId, cwd, id) => {
      const s = get().agentSessions[sessionId];
      const index = s?.queuedPrompts.findIndex((p) => p.id === id) ?? -1;
      if (!s || index < 0) return;
      const item = s.queuedPrompts[index];
      update(sessionId, (x) => ({
        ...x,
        queuedPrompts: x.queuedPrompts.filter((p) => p.id !== id),
      }));
      const ok = await get().agentSendPrompt(sessionId, cwd, toPromptInput(item));
      if (!ok) {
        update(sessionId, (x) => {
          const next = [...x.queuedPrompts];
          next.splice(Math.min(index, next.length), 0, item);
          return { ...x, queuedPrompts: next };
        });
      }
    },

    agentResumeQueue: (sessionId, cwd) => {
      update(sessionId, (s) => ({ ...s, queuePaused: false, lastCwd: cwd }));
      void drainNext(sessionId);
    },
```

- [ ] **Step 4: Run the tests and typecheck**

Run: `corepack pnpm vitest run test/renderer/store/agentQueue.test.ts test/renderer/store/agentSlice.test.ts`
Expected: all PASS. This includes the existing `drops pending bubbles when a run errors` test.
Run: `corepack pnpm typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/store/slices/agentSlice.ts test/renderer/store/agentQueue.test.ts
git commit -m "feat: drain the prompt queue after each run, pause on error or interrupt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Deleting a session drops its agent state

**Files:**
- Modify: `src/renderer/store/slices/sessionSlice.ts` (`deleteSession`, around line 466)
- Modify: `test/renderer/store/sessionSlice.test.ts` (`describe('deleteSession')`, around line 346)

**Interfaces:**
- Consumes: `AppState.agentSessions` (from `agentSlice`, already part of `AppState`).
- Produces: after a successful `deleteSession(id)`, `agentSessions[id]` is `undefined`.

- [ ] **Step 1: Write the failing test**

Add inside `describe('deleteSession', ...)` in `test/renderer/store/sessionSlice.test.ts`:

```ts
    it('drops the deleted session’s agent state, including its prompt queue', async () => {
      // Running, so queueing does not try to send right away.
      for (const id of ['session-1', 'session-2']) {
        store.getState().agentHandleStatus({ sessionId: id, state: 'running' });
      }
      store.getState().agentQueuePrompt('session-1', '/cwd', { text: 'later', images: [] });
      store.getState().agentQueuePrompt('session-2', '/cwd', { text: 'keep', images: [] });

      await store.getState().deleteSession('session-1');

      expect(store.getState().agentSessions['session-1']).toBeUndefined();
      expect(store.getState().agentSessions['session-2']?.queuedPrompts).toHaveLength(1);
    });
```

If `deleteSession` isn't resolved by default in this file's `beforeEach`, add `mockAPI.deleteSession.mockResolvedValue({ success: true })` at the start of the test, the same way the first test in the block gets it.

- [ ] **Step 2: Run the test to check it fails**

Run: `corepack pnpm vitest run test/renderer/store/sessionSlice.test.ts -t "agent state"`
Expected: FAIL. `agentSessions['session-1']` is still defined.

- [ ] **Step 3: Implement**

In `deleteSession` in `src/renderer/store/slices/sessionSlice.ts`, in the final `set({...})` after the tabs are closed, add an `agentSessions` entry:

```ts
    const state = get();
    const agentSessions = { ...state.agentSessions };
    delete agentSessions[sessionId];
    set({
      sessions: state.sessions.filter((s) => s.id !== sessionId),
      pinnedSessionIds: state.pinnedSessionIds.filter((id) => id !== sessionId),
      hiddenSessionIds: state.hiddenSessionIds.filter((id) => id !== sessionId),
      sidebarSelectedSessionIds: state.sidebarSelectedSessionIds.filter((id) => id !== sessionId),
      agentSessions,
      ...(state.selectedSessionId === sessionId ? { selectedSessionId: null } : {}),
    });
```

- [ ] **Step 4: Run the tests**

Run: `corepack pnpm vitest run test/renderer/store/sessionSlice.test.ts`
Expected: all PASS.
Run: `corepack pnpm typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/store/slices/sessionSlice.ts test/renderer/store/sessionSlice.test.ts
git commit -m "fix: drop a deleted session's agent state and prompt queue

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: PromptQueue component

**Files:**
- Create: `src/renderer/components/chat/PromptQueue.tsx`

**Interfaces:**
- Consumes: `QueuedPrompt` from `@renderer/store/slices/agentSlice`.
- Produces:
  ```ts
  export interface PromptQueueProps {
    items: QueuedPrompt[];
    paused: boolean;
    /** Edit is disabled (with a hint) when the composer already has text */
    canEdit: boolean;
    onMove: (id: string, direction: 'up' | 'down') => void;
    onEdit: (id: string) => void;
    onSendNow: (id: string) => void;
    onRemove: (id: string) => void;
    onResume: () => void;
    onClear: () => void;
  }
  export const PromptQueue: (props: Readonly<PromptQueueProps>) => React.JSX.Element | null;
  ```
  It only renders. It has no store access, so it is easy to read and reuse. It returns `null` when `items` is empty.

- [ ] **Step 1: Write the component**

Create `src/renderer/components/chat/PromptQueue.tsx`:

```tsx
/**
 * PromptQueue - prompts waiting to be sent after Claude's current run.
 *
 * Shown above the composer. Purely presentational: PromptComposer wires the
 * callbacks to the agent slice's queue actions.
 */

import { ArrowDown, ArrowUp, Image as ImageIcon, Pencil, Send, X } from 'lucide-react';

import type { QueuedPrompt } from '@renderer/store/slices/agentSlice';

export interface PromptQueueProps {
  items: QueuedPrompt[];
  paused: boolean;
  /** Edit is disabled (with a hint) when the composer already has text */
  canEdit: boolean;
  onMove: (id: string, direction: 'up' | 'down') => void;
  onEdit: (id: string) => void;
  onSendNow: (id: string) => void;
  onRemove: (id: string) => void;
  onResume: () => void;
  onClear: () => void;
}

const ICON_BUTTON =
  'flex size-6 shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-surface hover:text-text disabled:pointer-events-none disabled:opacity-30';

export const PromptQueue = ({
  items,
  paused,
  canEdit,
  onMove,
  onEdit,
  onSendNow,
  onRemove,
  onResume,
  onClear,
}: Readonly<PromptQueueProps>): React.JSX.Element | null => {
  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-surface-raised text-xs">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-text-secondary">
        <span className="font-medium">
          Queued ({items.length}){paused ? ' · Paused' : ''}
        </span>
        <span className="flex-1" />
        {paused && (
          <button
            onClick={onResume}
            className="rounded px-2 py-0.5 text-text transition-colors hover:bg-surface"
          >
            Resume
          </button>
        )}
        <button
          onClick={onClear}
          className="rounded px-2 py-0.5 transition-colors hover:bg-surface hover:text-text"
        >
          Clear all
        </button>
      </div>
      <ul>
        {items.map((item, index) => (
          <li key={item.id} className="flex items-center gap-1 px-3 py-1">
            <span className="min-w-0 flex-1 truncate text-text" title={item.text}>
              {item.text || <span className="text-text-muted">(images only)</span>}
            </span>
            {item.images.length > 0 && (
              <span className="flex shrink-0 items-center gap-0.5 text-text-muted">
                <ImageIcon className="size-3" />
                {item.images.length}
              </span>
            )}
            <button
              onClick={() => onMove(item.id, 'up')}
              disabled={index === 0}
              title="Move up"
              aria-label="Move up"
              className={ICON_BUTTON}
            >
              <ArrowUp className="size-3.5" />
            </button>
            <button
              onClick={() => onMove(item.id, 'down')}
              disabled={index === items.length - 1}
              title="Move down"
              aria-label="Move down"
              className={ICON_BUTTON}
            >
              <ArrowDown className="size-3.5" />
            </button>
            <button
              onClick={() => onEdit(item.id)}
              disabled={!canEdit}
              title={canEdit ? 'Edit' : 'Clear the message box to edit'}
              aria-label="Edit"
              className={ICON_BUTTON}
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              onClick={() => onSendNow(item.id)}
              title="Send now"
              aria-label="Send now"
              className={ICON_BUTTON}
            >
              <Send className="size-3.5" />
            </button>
            <button
              onClick={() => onRemove(item.id)}
              title="Remove"
              aria-label="Remove"
              className={ICON_BUTTON}
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
```

- [ ] **Step 2: Typecheck and lint**

Run: `corepack pnpm typecheck`
Expected: no errors.
Run: `corepack pnpm exec eslint src/renderer/components/chat/PromptQueue.tsx`
Expected: no errors. Fix any import-order or a11y rule the project enforces, in the style the rule asks for.

- [ ] **Step 3: Commit**

```bash
git add src/renderer/components/chat/PromptQueue.tsx
git commit -m "feat: PromptQueue list for prompts waiting on the current run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Wire the queue into the composer

**Files:**
- Modify: `src/renderer/components/chat/PromptComposer.tsx`

**Interfaces:**
- Consumes: from Tasks 1 and 2, the slice actions `agentQueuePrompt`, `agentRemoveQueued`, `agentMoveQueued`, `agentClearQueue`, `agentSendQueuedNow` and `agentResumeQueue`, plus the session fields `queuedPrompts` and `queuePaused`. From Task 4, `PromptQueue` and its props.
- Produces: user-facing behavior only.

Behavior:
- Idle: Enter and Cmd+Enter send as today.
- Running:
  - Enter queues the input and clears it.
  - Cmd+Enter (or Ctrl+Enter) and the new "Send now" button send it into the running turn.
- `runNativeCommand` still runs first, so those commands are never queued.
- `runningElsewhere` blocks everything, as today. The composer is not rendered at all in that case.

- [ ] **Step 1: Pull the new actions and state from the store**

Add `PromptQueue` to the imports, as a relative import alongside the other `./` component imports:

```ts
import { PromptQueue } from './PromptQueue';
```

Add `Send` to the existing `lucide-react` import.

In the `useStore(useShallow(...))` destructure (around line 98), add:

```ts
    agentQueuePrompt,
    agentRemoveQueued,
    agentMoveQueued,
    agentClearQueue,
    agentSendQueuedNow,
    agentResumeQueue,
```

and the matching selector entries:

```ts
      agentQueuePrompt: s.agentQueuePrompt,
      agentRemoveQueued: s.agentRemoveQueued,
      agentMoveQueued: s.agentMoveQueued,
      agentClearQueue: s.agentClearQueue,
      agentSendQueuedNow: s.agentSendQueuedNow,
      agentResumeQueue: s.agentResumeQueue,
```

Change the session-state line (around line 141) to:

```ts
  const { permissions, sendError, queuedPrompts, queuePaused } = session ?? EMPTY_STATE;
```

- [ ] **Step 2: Replace `sendText` with a version that queues or steers**

Replace the whole `sendText` `useCallback` (around lines 241-275) with:

```ts
  /**
   * Send the composer's prompt. While Claude is running, `steer` pushes it into the running
   * turn; otherwise it is queued for after the run.
   */
  const sendText = useCallback(
    async (prompt: string, attachments: ComposerImage[], steer = false) => {
      if (attachments.length === 0 && runNativeCommand(prompt)) return;
      if ((!prompt.trim() && attachments.length === 0) || sending || runningElsewhere) {
        return;
      }
      if (isRunning && !steer) {
        agentQueuePrompt(sessionId, cwd, { text: prompt.trim(), images: attachments });
        clearInput();
        return;
      }
      setSending(true);
      clearInput();
      const ok = await agentSendPrompt(sessionId, cwd, {
        text: prompt.trim(),
        images: attachments.map(({ mediaType, data }) => ({ mediaType, data })),
      });
      if (!ok) {
        setTextAndCaret(prompt);
        setImages(attachments);
      }
      setSending(false);
    },
    [
      runNativeCommand,
      isRunning,
      sending,
      runningElsewhere,
      clearInput,
      agentQueuePrompt,
      agentSendPrompt,
      sessionId,
      cwd,
      setTextAndCaret,
    ]
  );
```

- [ ] **Step 3: Cmd+Enter steers**

In `handleKeyDown`, in the `if (e.key === 'Enter')` block (around line 400), change `void sendText(text, images);` to:

```ts
      void sendText(text, images, e.metaKey || e.ctrlKey);
```

Shift+Enter (newline) and Alt+Enter (inserted newline) stay as they are, because they return earlier in the block.

- [ ] **Step 4: Edit callback**

After `sendText`, add:

```ts
  /** Move a queued prompt back into the composer (only when the composer is empty). */
  const editQueued = useCallback(
    (id: string) => {
      const item = queuedPrompts.find((p) => p.id === id);
      if (!item || text.trim() || images.length > 0) return;
      agentRemoveQueued(sessionId, id);
      setImages(item.images);
      setTextAndCaret(item.text);
    },
    [queuedPrompts, text, images.length, agentRemoveQueued, sessionId, setTextAndCaret]
  );
```

- [ ] **Step 5: Render the queue and the Send now button**

Right after the opening `<div className="mx-auto flex max-w-4xl flex-col gap-1.5">` (around line 487), before the `{runningElsewhere ? (` line, add:

```tsx
        {!runningElsewhere && (
          <PromptQueue
            items={queuedPrompts}
            paused={queuePaused}
            canEdit={!text.trim() && images.length === 0}
            onMove={(id, direction) => agentMoveQueued(sessionId, id, direction)}
            onEdit={editQueued}
            onSendNow={(id) => void agentSendQueuedNow(sessionId, cwd, id)}
            onRemove={(id) => agentRemoveQueued(sessionId, id)}
            onResume={() => agentResumeQueue(sessionId, cwd)}
            onClear={() => agentClearQueue(sessionId)}
          />
        )}
```

Replace the `{isRunning ? ( <Stop button> ) : ( <Send button> )}` block (around lines 571-595) with:

```tsx
              {isRunning ? (
                <>
                  <button
                    onClick={() => void sendText(text, images, true)}
                    disabled={!canSend}
                    title="Send now, into the current turn (⌘Enter)"
                    aria-label="Send now"
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text disabled:opacity-30"
                  >
                    <Send className="size-3.5" />
                  </button>
                  <button
                    onClick={() => void agentInterrupt(sessionId)}
                    title="Stop (Esc)"
                    className="flex size-7 shrink-0 items-center justify-center rounded-md bg-text text-surface transition-opacity hover:opacity-90"
                  >
                    <Square className="size-3 fill-current" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => void sendText(text, images)}
                  disabled={!canSend}
                  title="Send (Enter)"
                  className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[color:var(--composer-accent)] text-[color:var(--composer-accent-text)] transition-opacity hover:opacity-90 disabled:opacity-30"
                >
                  {sending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="size-4" />
                  )}
                </button>
              )}
```

Change the textarea `placeholder` running text from `'Claude is working… (Esc to stop)'` to:

```ts
                    ? 'Claude is working… Enter to queue · ⌘Enter to send now · Esc to stop'
```

- [ ] **Step 6: Typecheck, lint and run all tests**

Run: `corepack pnpm typecheck`
Expected: no errors.
Run: `corepack pnpm lint`
Expected: no errors. Fix what it reports in the style it asks for.
Run: `corepack pnpm test`
Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/components/chat/PromptComposer.tsx
git commit -m "feat: queue prompts while Claude runs, Cmd+Enter to send now

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Manual check (after all tasks, by the user or the controller in `pnpm dev`)

1. Start a long prompt. While it runs, type two prompts and press Enter on each. Both show in the queue list, and the composer clears each time.
2. Let the run finish. The first queued prompt sends by itself, and the second waits for the next run.
3. While running, type a prompt and press Cmd+Enter. Claude picks it up during the current turn.
4. Queue a prompt, then press Esc. The queue shows "Paused". Resume sends the next prompt.
5. Use up, down, edit, send now and remove on queued items. Edit is disabled while the composer has text.
6. Run `/context` while running. It opens the panel and is not queued.
