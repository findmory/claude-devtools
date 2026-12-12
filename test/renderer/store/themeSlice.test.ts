import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installMockElectronAPI, type MockElectronAPI } from '../../mocks/electronAPI';

import { createTestStore, type TestStore } from './storeTestUtils';

import type { ThemeFile, ThemeListEntry } from '../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

const LIST: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416'] },
  { id: 'mine', name: 'Mine', builtIn: false, swatches: ['#101010'] },
  {
    id: 'broken',
    name: 'broken.json',
    builtIn: false,
    swatches: [],
    errors: ['Could not read file: not valid JSON'],
  },
];

describe('themeSlice', () => {
  let store: TestStore;
  let mockAPI: MockElectronAPI;

  beforeEach(() => {
    mockAPI = installMockElectronAPI();
    store = createTestStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts with the built-ins and not loaded', () => {
    const s = store.getState();
    expect(s.themeList.map((e) => e.id)).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
    expect(s.themesLoaded).toBe(false);
    expect(s.customThemes).toEqual([]);
  });

  it('loads the list and fetches only usable custom files', async () => {
    mockAPI.themes.list.mockResolvedValue(LIST);
    mockAPI.themes.get.mockResolvedValue(mine);
    await store.getState().fetchThemes();
    const s = store.getState();
    expect(mockAPI.themes.get).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.get).toHaveBeenCalledWith('mine');
    expect(s.themeList).toEqual(LIST);
    expect(s.customThemes).toEqual([mine]);
    expect(s.themesLoaded).toBe(true);
    expect(s.themesLoading).toBe(false);
    expect(s.themesError).toBeNull();
  });

  it('keeps the old list and records the error when loading fails', async () => {
    mockAPI.themes.list.mockRejectedValue(new Error('boom'));
    await store.getState().fetchThemes();
    const s = store.getState();
    expect(s.themesError).toBe('boom');
    expect(s.themesLoaded).toBe(true);
    expect(s.themeList).toHaveLength(5);
    expect(console.error).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockClear();
  });

  it('turns an import failure into errors', async () => {
    mockAPI.themes.importFromFile.mockRejectedValue(new Error('dialog failed'));
    expect(await store.getState().importThemeFromFile()).toEqual({
      ok: false,
      errors: ['dialog failed'],
      warnings: [],
    });
  });
});

describe('themeSlice in browser mode', () => {
  it('lists built-ins only and counts as loaded', async () => {
    const mockAPI = installMockElectronAPI() as unknown as { themes?: unknown };
    delete mockAPI.themes;
    const store = createTestStore();
    await store.getState().fetchThemes();
    expect(store.getState().themesLoaded).toBe(true);
    expect(store.getState().themeList).toHaveLength(5);
    expect(await store.getState().importThemeFromFile()).toBeNull();
  });
});
