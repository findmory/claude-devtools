import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getAgentActivity,
  pickShownPane,
  reconcilePendingPrompts,
} from '../../../src/renderer/store/slices/agentSlice';

import { pluginSectionKey, TERMINAL_SECTION_KEY } from '../../../src/renderer/store/slices/uiSlice';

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

describe('getAgentActivity', () => {
  const base = {
    status: { sessionId: SESSION, state: 'idle' as const },
    permissions: [],
    pendingPrompts: [],
    attention: null,
    sendError: null,
    pluginPanes: [],
    shownPluginPaneId: null,
    pluginRevision: 0,
  };
  const question = {
    kind: 'question',
    sessionId: SESSION,
    requestId: 'r1',
    title: 'Claude has a question',
    questions: [],
  } as never;

  it('is null for unknown or idle sessions', () => {
    expect(getAgentActivity(undefined)).toBeNull();
    expect(getAgentActivity(base)).toBeNull();
  });

  it('is working while running', () => {
    expect(getAgentActivity({ ...base, status: { sessionId: SESSION, state: 'running' } })).toBe(
      'working'
    );
  });

  it('is waiting when a request is pending, even while running', () => {
    expect(
      getAgentActivity({
        ...base,
        status: { sessionId: SESSION, state: 'running' },
        permissions: [question],
      })
    ).toBe('waiting');
    expect(getAgentActivity({ ...base, attention: 'approval' })).toBe('waiting');
  });

  it('is finished when a run ended unseen', () => {
    expect(getAgentActivity({ ...base, attention: 'finished' })).toBe('finished');
  });

  it('is working when the session file shows a turn in progress elsewhere', () => {
    expect(getAgentActivity(undefined, true)).toBe('working');
    expect(getAgentActivity(base, true)).toBe('working');
    expect(getAgentActivity({ ...base, attention: 'finished' }, true)).toBe('working');
  });

  it('is still waiting when the file is ongoing and a request is pending', () => {
    expect(getAgentActivity({ ...base, permissions: [question] }, true)).toBe('waiting');
  });
});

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

  it('shows the right panel and unfolds a pane when it opens', () => {
    const store = createTestStore();
    const key = pluginSectionKey(git.id);
    store.getState().toggleRightPanelSection(key);
    expect(store.getState().rightPanelCollapsed).toBe(true);
    expect(store.getState().rightPanelCollapsedSections[key]).toBe(true);

    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [git], shownId: null });
    expect(store.getState().rightPanelCollapsed).toBe(false);
    expect(store.getState().rightPanelCollapsedSections[key]).toBeUndefined();
  });

  it('leaves the panel alone on a roster that adds nothing', () => {
    const store = createTestStore();
    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [git], shownId: null });
    store.getState().toggleRightPanel();
    store.getState().toggleRightPanelSection(TERMINAL_SECTION_KEY);

    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [git], shownId: null });
    expect(store.getState().rightPanelCollapsed).toBe(true);
    expect(store.getState().rightPanelCollapsedSections[TERMINAL_SECTION_KEY]).toBe(true);
  });

  it('unfolds a pane the CLI shows again, but not one shown because another closed', () => {
    const store = createTestStore();
    store.getState().agentHandlePluginPanes({
      sessionId: SESSION,
      panes: [git, other],
      shownId: other.id,
    });
    store.getState().toggleRightPanelSection(pluginSectionKey(git.id));

    // /git again: same roster, git becomes the shown pane
    store.getState().agentHandlePluginPanes({
      sessionId: SESSION,
      panes: [git, other],
      shownId: git.id,
    });
    expect(store.getState().rightPanelCollapsedSections[pluginSectionKey(git.id)]).toBeUndefined();

    // Closing git moves the shown pane to notes; folded notes stays folded
    store.getState().toggleRightPanelSection(pluginSectionKey(other.id));
    store.getState().toggleRightPanel();
    store.getState().agentHandlePluginPanes({ sessionId: SESSION, panes: [other], shownId: null });
    expect(store.getState().rightPanelCollapsedSections[pluginSectionKey(other.id)]).toBe(true);
    expect(store.getState().rightPanelCollapsed).toBe(true);
  });
});
