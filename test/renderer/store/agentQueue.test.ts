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
