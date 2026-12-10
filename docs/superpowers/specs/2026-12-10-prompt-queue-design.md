# Prompt Queue Design

Date: 12-10-2026
Status: Approved design, pending spec review

## Problem

While a session is running, the composer ignores Enter and the Send button is replaced by Stop
(`src/renderer/components/chat/PromptComposer.tsx`, `sendText` returns early on `isRunning`).
You have to wait for the run to finish before typing the next instruction. There is also no way to
steer a run that is in progress.

## Goals

1. While a run is going, prompts can be queued. They are sent one at a time, in order, after each
   run finishes.
2. Any prompt can instead be sent now, into the running turn. Claude Code picks it up at its next
   tool step.
3. Queued prompts can be edited, sent now, removed and reordered before they go out.
4. After an error, an interrupt or a failed send, the queue pauses. Nothing more is sent until the
   user presses Resume.

## Non-goals (v1)

- Saving the queue to disk. The queue lives in memory and is lost when the app restarts.
- Drag to reorder.
- Queueing for a session that is running in another process.
- Queueing commands the app handles itself (the commands caught by `runNativeCommand`).

## Approach

The queue lives in the renderer's Zustand `agentSlice`, keyed by session like the rest of
`AgentSessionState`. The store is global, so the queue keeps draining when you switch tabs.
Draining reuses the existing `agentSendPrompt`, so pending bubbles, `sendError` and the reconcile
logic do not change.

Rejected alternative: a queue in the main process, inside `AgentSessionManager`. It would survive a
renderer reload, but it needs new IPC channels for list, edit, reorder and remove, plus status events
to keep the UI in sync. That is more moving parts for nothing the goals need.

`sendPrompt` already pushes into the streaming `InputQueue` whether or not a turn is running.
The main process needs one change. The CLI may run a mid-turn "send now" as its own turn, with
its own `result`, and today every `result` sets the runner to idle. The SDK result carries
`queued_turn_count`: above 0 means more turns follow. `AgentSessionManager` stays `running`
while that count is above 0 (and the run did not fail or get interrupted), so the renderer only
sees idle once the CLI is truly done.

## State

Added to `AgentSessionState` in `src/renderer/store/slices/agentSlice.ts`:

```ts
export interface QueuedPrompt {
  id: string;
  text: string;
  images: ComposerImage[]; // id, name, mediaType, data and thumbnail url, enough to restore into the composer
}

/** Last cwd passed to agentSendPrompt or agentQueuePrompt, used when draining. */
lastCwd: string | null;

queuedPrompts: QueuedPrompt[];
queuePaused: boolean;
/** Set by agentInterrupt; cleared on the next send. Tells an interrupted idle apart from a clean finish. */
interruptRequested: boolean;
/** True while the queue is sending its next item. Stops a double send. */
queueDraining: boolean;
```

`emptySession` initializes these to `[]`, `false`, `false`, `false`.

## Slice actions

| Action | Behavior |
|---|---|
| `agentQueuePrompt(sessionId, prompt)` | Adds the prompt to the end of the queue. If the session is idle and the queue is not paused, it drains right away (covers queueing at the moment a run ends). |
| `agentRemoveQueued(sessionId, id)` | Removes the item. |
| `agentMoveQueued(sessionId, id, direction: 'up' \| 'down')` | Swaps the item with its neighbor. Does nothing at either end. |
| `agentSendQueuedNow(sessionId, cwd, id)` | Removes the item and calls `agentSendPrompt` right away. If that fails, the item goes back to its old position. |
| `agentResumeQueue(sessionId, cwd)` | Clears `queuePaused`, then drains if idle. |
| `agentClearQueue(sessionId)` | Empties the queue and clears `queuePaused`. |

Editing an item is done in the composer: remove it from the queue and load its text and images
into the input. That needs no slice action of its own.

`cwd`: `agentHandleStatus` gets no cwd. The slice saves the last `cwd` used by `agentSendPrompt`
or `agentQueuePrompt` on the session state as `lastCwd`, and draining uses it.

## Draining

In `agentHandleStatus`, compare the old and new `state`:

- `running → idle`:
  - If `interruptRequested` is set, set `queuePaused` to true and do not drain.
  - Otherwise, if the queue is not paused, has items and `queueDraining` is false, drain one item.
- `→ error`: set `queuePaused` to true.

Draining one item:

1. Set `queueDraining` to true and take the first item off the queue.
2. `await agentSendPrompt(sessionId, lastCwd, item)`.
3. If that returns false, put the item back at the front and set `queuePaused` to true.
4. Set `queueDraining` to false.

The next item drains on the next `running → idle` change. The queue never sends more than one item
per finished run.

`agentInterrupt` sets `interruptRequested` to true before it calls the API. `agentSendPrompt` clears
it. The main process hides the error from an interrupted run (`AgentSessionManager.consume`, the
`!runner.interrupted` check), so on the renderer side an interrupt looks like a plain `idle`. The
flag is how the slice tells the two apart.

## Composer

In `src/renderer/components/chat/PromptComposer.tsx`:

- `sendText` no longer returns early on `isRunning`. When running:
  - Enter calls `agentQueuePrompt` and clears the input.
  - Cmd+Enter and the "Send now" button call `agentSendPrompt` directly, which steers the run.
- When idle, Enter and Cmd+Enter send as they do today.
- `runNativeCommand` still runs first, so those commands never queue.
- `runningElsewhere` still blocks everything.
- While running, the action area shows Stop plus a small "Send now" button. Send now is disabled
  when the input is empty.
- The placeholder text says Enter queues and Cmd+Enter sends now while running.

## Queue list

New component `src/renderer/components/chat/PromptQueue.tsx`, shown right above the composer when
the queue has items.

- One row per item: text on one truncated line, an image count if it has images, then buttons for
  up, down, edit, send now and remove.
- When `queuePaused` is true, a header shows "Paused" with Resume and Clear all buttons.
- Styled with the existing composer and card CSS variables (`--card-*`, `--composer-*`). No new
  theme tokens.

## Error handling

- A failed `agentSendPrompt` already sets `sendError`, which shows under the composer. Queue
  failures use the same path, plus the pause.
- Deleting a session from the sidebar must clear its queue. Today nothing in the slices removes
  the `agentSessions` entry on delete, so the plan adds an `agentClearQueue` call (or entry removal)
  to the delete flow.

## Testing

Unit tests in `test/renderer/store/agentQueue.test.ts`, with `api.agent` mocked:

- Queue, remove, move up and down, including at both ends.
- Drains one item on a clean `running → idle`, and only one.
- Repeated idle events while a send is in flight do not double send.
- Pauses on `error`. Pauses on idle after `agentInterrupt`. Does not drain while paused.
- Resume drains when idle.
- A failed send puts the item back at the front and pauses.
- Send now on a queued item: success removes it, failure puts it back in place.
- Queueing while idle and not paused sends right away.

The composer keybindings and queue list are checked by hand in the running app (`pnpm dev`).
