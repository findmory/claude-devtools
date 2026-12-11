import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installMockElectronAPI, type MockElectronAPI } from '../../mocks/electronAPI';

import { createTestStore, type TestStore } from './storeTestUtils';

import type { LinkProfilesState } from '../../../src/shared/types/linkProfiles';

const URL = 'https://example.com';

const STATE: LinkProfilesState = {
  chromeAvailable: true,
  profiles: [
    { dir: 'Default', name: 'Mike' },
    { dir: 'Profile 2', name: 'rev.com' },
  ],
  repoChoices: { 'repo-saved': { kind: 'chrome', profileDir: 'Profile 2' } },
  lastProfileDir: null,
};

const GROUPS = [
  { id: 'repo-saved', name: 'saved', worktrees: [{ id: 'proj-saved' }] },
  { id: 'repo-new', name: 'fresh', worktrees: [{ id: 'proj-new' }] },
];

describe('linkSlice', () => {
  let store: TestStore;
  let mockAPI: MockElectronAPI;

  beforeEach(() => {
    mockAPI = installMockElectronAPI();
    mockAPI.links.getState.mockResolvedValue(STATE);
    mockAPI.getRepositoryGroups = vi.fn().mockResolvedValue(GROUPS);
    store = createTestStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function openSessionTab(projectId: string): string {
    store.getState().openTab({ type: 'session', label: 's', sessionId: 's1', projectId });
    return store.getState().getActiveTab()!.id;
  }

  it('opens straight into the saved profile', async () => {
    openSessionTab('proj-saved');
    await store.getState().openLink(URL);
    expect(mockAPI.links.open).toHaveBeenCalledWith(URL, {
      kind: 'chrome',
      profileDir: 'Profile 2',
    });
    expect(store.getState().linkPicker).toBeNull();
  });

  it('fetches repository groups when they are not loaded yet', async () => {
    openSessionTab('proj-saved');
    expect(store.getState().repositoryGroups).toEqual([]);
    await store.getState().openLink(URL);
    expect(mockAPI.getRepositoryGroups).toHaveBeenCalled();
    expect(mockAPI.links.open).toHaveBeenCalled();
  });

  it('asks for a repo without a saved choice', async () => {
    openSessionTab('proj-new');
    await store.getState().openLink(URL);
    expect(mockAPI.links.open).not.toHaveBeenCalled();
    expect(store.getState().linkPicker).toEqual({
      url: URL,
      repositoryId: 'repo-new',
      repositoryName: 'fresh',
    });
  });

  it('uses the tab the link was clicked in, not the active tab', async () => {
    const savedTabId = openSessionTab('proj-saved');
    store
      .getState()
      .openTab(
        { type: 'session', label: 's2', sessionId: 's2', projectId: 'proj-new' },
        { forceNewTab: true }
      );
    expect(store.getState().getActiveTab()!.projectId).toBe('proj-new');

    await store.getState().openLink(URL, { sourceTabId: savedTabId });
    expect(mockAPI.links.open).toHaveBeenCalledWith(URL, {
      kind: 'chrome',
      profileDir: 'Profile 2',
    });
  });

  it('asks on Option-click even with a saved choice', async () => {
    openSessionTab('proj-saved');
    await store.getState().openLink(URL, { forcePicker: true });
    expect(store.getState().linkPicker?.repositoryId).toBe('repo-saved');
  });

  it('opens the system default when no tab has a project', async () => {
    await store.getState().openLink(URL);
    expect(mockAPI.links.open).toHaveBeenCalledWith(URL, { kind: 'system' });
  });

  it('picking without "always" opens once and saves nothing', async () => {
    openSessionTab('proj-new');
    await store.getState().openLink(URL);
    await store.getState().resolveLinkPicker({ kind: 'chrome', profileDir: 'Default' }, false);

    expect(mockAPI.links.open).toHaveBeenCalledWith(URL, { kind: 'chrome', profileDir: 'Default' });
    expect(mockAPI.links.setRepoChoice).not.toHaveBeenCalled();
    expect(mockAPI.links.setLastProfile).toHaveBeenCalledWith('Default');
    expect(store.getState().linkState?.lastProfileDir).toBe('Default');
    expect(store.getState().linkPicker).toBeNull();
  });

  it('picking with "always" saves the choice for the repo', async () => {
    const saved = {
      ...STATE,
      repoChoices: { ...STATE.repoChoices, 'repo-new': { kind: 'system' as const } },
    };
    mockAPI.links.setRepoChoice.mockResolvedValue(saved);
    openSessionTab('proj-new');
    await store.getState().openLink(URL);
    await store.getState().resolveLinkPicker({ kind: 'system' }, true);

    expect(mockAPI.links.setRepoChoice).toHaveBeenCalledWith('repo-new', { kind: 'system' });
    expect(mockAPI.links.setLastProfile).not.toHaveBeenCalled();
    expect(mockAPI.links.open).toHaveBeenCalledWith(URL, { kind: 'system' });
    expect(store.getState().linkState?.repoChoices['repo-new']).toEqual({ kind: 'system' });
  });

  it('cancelling the picker opens nothing', async () => {
    openSessionTab('proj-new');
    await store.getState().openLink(URL);
    store.getState().cancelLinkPicker();
    expect(store.getState().linkPicker).toBeNull();
    expect(mockAPI.links.open).not.toHaveBeenCalled();
  });

  it('setRepoLinkChoice saves and refreshes state', async () => {
    const cleared = { ...STATE, repoChoices: {} };
    mockAPI.links.setRepoChoice.mockResolvedValue(cleared);
    await store.getState().setRepoLinkChoice('repo-saved', null);
    expect(mockAPI.links.setRepoChoice).toHaveBeenCalledWith('repo-saved', null);
    expect(store.getState().linkState).toEqual(cleared);
  });
});
