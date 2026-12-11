/**
 * UI slice tests: the file viewer pane's per-tab state.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { CONTEXT_SECTION_KEY, FILE_SECTION_KEY } from '../../../src/renderer/store/slices/uiSlice';
import { getFullResetState } from '../../../src/renderer/store/utils/stateResetHelpers';
import { installMockElectronAPI } from '../../mocks/electronAPI';

import { createTestStore, type TestStore } from './storeTestUtils';

describe('uiSlice file pane', () => {
  let store: TestStore;

  beforeEach(() => {
    installMockElectronAPI();
    store = createTestStore();
  });

  it('opens a file, shows the panel and unfolds the File section', () => {
    store.setState({
      rightPanelCollapsed: true,
      rightPanelCollapsedSections: { [FILE_SECTION_KEY]: true, terminal: true },
    });

    store.getState().openFileInPane('tab-1', { path: '/p/a.md', line: 3 });

    const state = store.getState();
    expect(state.openFilesByTab['tab-1']).toEqual({ path: '/p/a.md', line: 3, view: 'rendered' });
    expect(state.rightPanelCollapsed).toBe(false);
    expect(state.rightPanelCollapsedSections).toEqual({ terminal: true });
  });

  it('replaces the open file and resets the view for a new path', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().setFilePaneView('tab-1', 'raw');
    store.getState().openFileInPane('tab-1', { path: '/p/b.md' });
    expect(store.getState().openFilesByTab['tab-1']).toEqual({ path: '/p/b.md', view: 'rendered' });
  });

  it('keeps the view and updates the line for the same path', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().setFilePaneView('tab-1', 'raw');
    store.getState().openFileInPane('tab-1', { path: '/p/a.md', line: 9 });
    expect(store.getState().openFilesByTab['tab-1']).toEqual({
      path: '/p/a.md',
      line: 9,
      view: 'raw',
    });
  });

  it('keeps tabs separate', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().openFileInPane('tab-2', { path: '/p/b.md' });
    expect(store.getState().openFilesByTab['tab-1'].path).toBe('/p/a.md');
    expect(store.getState().openFilesByTab['tab-2'].path).toBe('/p/b.md');
  });

  it('ignores a view change for a tab with no open file', () => {
    store.getState().setFilePaneView('tab-1', 'raw');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('closes the file', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    store.getState().closeFilePane('tab-1');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('clears the file when the tab UI state is cleaned up, even with no tab UI state', () => {
    store.getState().openFileInPane('tab-1', { path: '/p/a.md' });
    expect(store.getState().tabUIStates.has('tab-1')).toBe(false);
    store.getState().cleanupTabUIState('tab-1');
    expect(store.getState().openFilesByTab).toEqual({});
  });

  it('full reset clears every open file', () => {
    expect(getFullResetState().openFilesByTab).toEqual({});
  });
});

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
