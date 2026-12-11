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
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
    // A real running -> idle while the first drained send is still pending.
    setRunning(store);
    setIdle(store);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
    // So does resuming.
    store.getState().agentResumeQueue(SESSION, CWD);
    await flush();
    expect(agentMock.sendPrompt).toHaveBeenCalledTimes(1);
    release();
    await flush();
  });

  it('unpauses after a successful drain of the last queued prompt', async () => {
    store.getState().agentClearQueue(SESSION);
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'last', images: [] });
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    expect(session(store).queuePaused).toBe(true);
    store.getState().agentResumeQueue(SESSION, CWD);
    await flush();
    expect(queued(store)).toEqual([]);
    expect(session(store).queuePaused).toBe(false);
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

  it('does not stay paused once the queue is emptied', async () => {
    store.getState().agentClearQueue(SESSION);
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'solo', images: [] });
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    expect(session(store).queuePaused).toBe(true);
    store.getState().agentRemoveQueued(SESSION, session(store).queuedPrompts[0].id);
    expect(session(store).queuePaused).toBe(false);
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

  function pauseWithQueue(): void {
    store.getState().agentClearQueue(SESSION);
    store.getState().agentQueuePrompt(SESSION, CWD, { text: 'solo', images: [] });
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    expect(session(store).queuePaused).toBe(true);
  }

  it('stays paused with the prompt queued when send now fails on a paused queue', async () => {
    pauseWithQueue();
    agentMock.sendPrompt.mockRejectedValue(new Error('nope'));
    await store.getState().agentSendQueuedNow(SESSION, CWD, session(store).queuedPrompts[0].id);
    expect(queued(store)).toEqual(['solo']);
    expect(session(store).queuePaused).toBe(true);
  });

  it('unpauses when send now sends the last prompt of a paused queue', async () => {
    pauseWithQueue();
    agentMock.sendPrompt.mockResolvedValue(undefined);
    await store.getState().agentSendQueuedNow(SESSION, CWD, session(store).queuedPrompts[0].id);
    expect(queued(store)).toEqual([]);
    expect(session(store).queuePaused).toBe(false);
  });
});
