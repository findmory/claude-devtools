import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  pickShownPane,
  reconcilePendingPrompts,
} from '../../../src/renderer/store/slices/agentSlice';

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

describe('reconcilePendingPrompts', () => {
  const pending = [
    { id: 'a', text: 'first', imageUrls: [], sentAt: 10_000 },
    { id: 'b', text: '/compact', imageUrls: [], sentAt: 20_000 },
  ];

  it('keeps prompts that have not appeared yet', () => {
    expect(reconcilePendingPrompts(pending, [1_000])).toBe(pending);
  });

  it('drops the oldest prompt for each user message at or after its send time', () => {
    expect(reconcilePendingPrompts(pending, [1_000, 10_500])).toEqual([pending[1]]);
    expect(reconcilePendingPrompts(pending, [10_500, 20_100])).toEqual([]);
  });

  it('tolerates the JSONL timestamp being slightly earlier than the send time', () => {
    expect(reconcilePendingPrompts(pending, [9_000])).toEqual([pending[1]]);
  });
});

describe('agentSlice', () => {
  let store: ReturnType<typeof createTestStore>;

  beforeEach(() => {
    vi.resetAllMocks();
    store = createTestStore();
  });

  it('shows a pending bubble as soon as a prompt is sent', async () => {
    agentMock.sendPrompt.mockResolvedValue(undefined);
    await store.getState().agentSendPrompt(SESSION, '/cwd', { text: 'hello' });
    const session = store.getState().agentSessions[SESSION];
    expect(session?.pendingPrompts.map((p) => p.text)).toEqual(['hello']);
    expect(agentMock.sendPrompt).toHaveBeenCalledWith(SESSION, '/cwd', { text: 'hello' });
  });

  it('removes the bubble and records the error when sending fails', async () => {
    agentMock.sendPrompt.mockRejectedValue(new Error('running elsewhere'));
    const ok = await store.getState().agentSendPrompt(SESSION, '/cwd', { text: 'hello' });
    const session = store.getState().agentSessions[SESSION];
    expect(ok).toBe(false);
    expect(session?.pendingPrompts).toEqual([]);
    expect(session?.sendError).toBe('running elsewhere');
  });

  it('tracks permission requests and clears approval attention when all are answered', () => {
    const s = store.getState();
    s.agentHandlePermission({
      requestId: 'r1',
      sessionId: SESSION,
      toolName: 'Bash',
      title: 'Run ls',
      detail: 'ls',
    });
    s.agentSetAttention(SESSION, 'approval');
    store.getState().agentHandlePermissionResolved(SESSION, 'r1');
    const session = store.getState().agentSessions[SESSION];
    expect(session?.permissions).toEqual([]);
    expect(session?.attention).toBeNull();
  });

  it('clears the finished badge but not the approval badge when the tab is viewed', () => {
    store.getState().agentSetAttention(SESSION, 'finished');
    store.getState().agentClearAttention(SESSION);
    expect(store.getState().agentSessions[SESSION]?.attention).toBeNull();

    store.getState().agentSetAttention(SESSION, 'approval');
    store.getState().agentClearAttention(SESSION);
    expect(store.getState().agentSessions[SESSION]?.attention).toBe('approval');
  });

  it('drops pending bubbles when a run errors', async () => {
    agentMock.sendPrompt.mockResolvedValue(undefined);
    await store.getState().agentSendPrompt(SESSION, '/cwd', { text: 'hello' });
    store.getState().agentHandleStatus({ sessionId: SESSION, state: 'error', error: 'boom' });
    expect(store.getState().agentSessions[SESSION]?.pendingPrompts).toEqual([]);
  });
});

describe('plugin panes', () => {
  const git = { id: 'source-control', title: 'Source Control', plugin: 'source-control' };
  const other = { id: 'notes', title: 'Notes', plugin: 'notes' };

  it('shows the CLI’s pick, else the first open pane', () => {
    expect(pickShownPane({ sessionId: SESSION, panes: [git, other], shownId: 'notes' })).toBe(
      'notes'
    );
    expect(pickShownPane({ sessionId: SESSION, panes: [git, other], shownId: 'gone' })).toBe(
      git.id
    );
    expect(pickShownPane({ sessionId: SESSION, panes: [], shownId: null })).toBeNull();
  });

  it('stores the roster and bumps the revision on each roster and redraw', () => {
    const store = createTestStore();
    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [git], shownId: null });
    let session = store.getState().agentSessions[SESSION]!;
    expect(session.pluginPanes).toEqual([git]);
    expect(session.shownPluginPaneId).toBe(git.id);
    expect(session.pluginRevision).toBe(1);

    store.getState().agentHandlePluginInvalidate(SESSION);
    session = store.getState().agentSessions[SESSION]!;
    expect(session.pluginRevision).toBe(2);

    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [], shownId: null });
    session = store.getState().agentSessions[SESSION]!;
    expect(session.pluginPanes).toEqual([]);
    expect(session.shownPluginPaneId).toBeNull();
  });
});
