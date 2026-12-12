import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { activeThemeFile } from '../../../src/renderer/hooks/useTheme';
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

describe('themeSlice editing', () => {
  let store: TestStore;
  let mockAPI: MockElectronAPI;

  beforeEach(() => {
    vi.useFakeTimers();
    mockAPI = installMockElectronAPI();
    mockAPI.themes.list.mockResolvedValue(LIST);
    // Like main: a saved file is what the next get returns
    const files = new Map<string, ThemeFile>([['mine', mine]]);
    mockAPI.themes.get.mockImplementation((id: string) => Promise.resolve(files.get(id) ?? null));
    mockAPI.themes.save.mockImplementation((t: ThemeFile) => {
      files.set(t.id, t);
      return Promise.resolve(t);
    });
    store = createTestStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ignores a fetch response that a newer fetch overtook', async () => {
    let resolveFirst: (v: ThemeListEntry[]) => void = () => undefined;
    mockAPI.themes.list
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(LIST);
    const first = store.getState().fetchThemes();
    await store.getState().fetchThemes();
    resolveFirst([LIST[0]]);
    await first;
    expect(store.getState().themeList).toEqual(LIST);
  });

  it('autosaves the draft after 500 ms and keeps the original for Revert', async () => {
    await store.getState().fetchThemes();
    const edited = { ...mine, palette: { ...mine.palette, red: '#ff0000' } };
    store.getState().updateThemeDraft(edited);
    expect(store.getState().themeDraft).toEqual(edited);
    expect(store.getState().themeSaveStatus).toBe('pending');
    expect(store.getState().themeRevertSnapshots.mine).toEqual(mine);

    await vi.advanceTimersByTimeAsync(499);
    expect(mockAPI.themes.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.save).toHaveBeenCalledWith(edited);
    expect(store.getState().themeSaveStatus).toBe('saved');
    expect(store.getState().customThemes).toContainEqual(edited);
  });

  it('saves once for a burst of edits', async () => {
    await store.getState().fetchThemes();
    for (const red of ['#110000', '#220000', '#330000']) {
      store.getState().updateThemeDraft({ ...mine, palette: { ...mine.palette, red } });
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(mockAPI.themes.save.mock.calls[0][0].palette.red).toBe('#330000');
  });

  it('clears the draft after a save, so a hand edit to the file shows', async () => {
    await store.getState().fetchThemes();
    const edited = { ...mine, palette: { ...mine.palette, red: '#ff0000' } };
    store.getState().updateThemeDraft(edited);
    await vi.advanceTimersByTimeAsync(500);
    expect(store.getState().themeDraft).toBeNull();
    expect(store.getState().themeSaveStatus).toBe('saved');

    const handEdited = { ...mine, palette: { ...mine.palette, red: '#00ff00' } };
    mockAPI.themes.get.mockResolvedValue(handEdited);
    await store.getState().fetchThemes();
    const { themeDraft, customThemes } = store.getState();
    expect(activeThemeFile('mine', themeDraft, customThemes)).toEqual(handEdited);
  });

  it('keeps the draft when a newer edit arrived during the save', async () => {
    await store.getState().fetchThemes();
    let finishSave: (t: ThemeFile) => void = () => undefined;
    mockAPI.themes.save.mockImplementationOnce(
      () => new Promise<ThemeFile>((r) => (finishSave = r))
    );
    const first = { ...mine, name: 'First' };
    store.getState().updateThemeDraft(first);
    await vi.advanceTimersByTimeAsync(500);
    const second = { ...mine, name: 'Second' };
    store.getState().updateThemeDraft(second);
    finishSave(first);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState().themeDraft).toEqual(second);
    expect(store.getState().themeSaveStatus).toBe('pending');
  });

  it('ignores a fetch that started before a save and finished after it', async () => {
    await store.getState().fetchThemes();
    let finishList: (v: ThemeListEntry[]) => void = () => undefined;
    mockAPI.themes.list.mockImplementationOnce(
      () => new Promise<ThemeListEntry[]>((r) => (finishList = r))
    );
    const fetching = store.getState().fetchThemes();
    const edited = { ...mine, name: 'Edited' };
    store.getState().updateThemeDraft(edited);
    await vi.advanceTimersByTimeAsync(500);
    expect(store.getState().themeDraft).toBeNull();
    finishList(LIST);
    await fetching;
    const { themeDraft, customThemes } = store.getState();
    expect(activeThemeFile('mine', themeDraft, customThemes)).toEqual(edited);
    expect(store.getState().themesLoading).toBe(false);
  });

  it('fetches again after a save, so the list is not left stale', async () => {
    await store.getState().fetchThemes();
    let finishList: (v: ThemeListEntry[]) => void = () => undefined;
    mockAPI.themes.list.mockImplementationOnce(
      () => new Promise<ThemeListEntry[]>((r) => (finishList = r))
    );
    const fetching = store.getState().fetchThemes();
    const callsBefore = mockAPI.themes.list.mock.calls.length;
    const newer: ThemeListEntry[] = [...LIST, { ...LIST[1], id: 'new', name: 'New' }];
    mockAPI.themes.list.mockResolvedValue(newer);
    store.getState().updateThemeDraft({ ...mine, name: 'Edited' });
    await vi.advanceTimersByTimeAsync(500);
    finishList(LIST);
    await fetching;
    await vi.advanceTimersByTimeAsync(0);
    expect(mockAPI.themes.list.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(store.getState().themeList).toEqual(newer);
    expect(store.getState().themesLoaded).toBe(true);
  });

  it('starts a fresh draft and keeps the first snapshot after a save', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'One' });
    await vi.advanceTimersByTimeAsync(500);
    store.getState().updateThemeDraft({ ...mine, name: 'Two' });
    expect(store.getState().themeDraft?.name).toBe('Two');
    expect(store.getState().themeSaveStatus).toBe('pending');
    expect(store.getState().themeRevertSnapshots.mine).toEqual(mine);
  });

  it('reverts to the pre-edit theme after the draft was cleared by a save', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'Changed' });
    await vi.advanceTimersByTimeAsync(500);
    expect(store.getState().themeDraft).toBeNull();
    await store.getState().revertThemeEdits('mine');
    expect(mockAPI.themes.save).toHaveBeenLastCalledWith(mine);
    const { themeDraft, customThemes } = store.getState();
    expect(activeThemeFile('mine', themeDraft, customThemes)).toEqual(mine);
    expect(store.getState().themeSaveStatus).toBe('saved');
  });

  it('lists a duplicate before duplicateTheme returns', async () => {
    await store.getState().fetchThemes();
    const copy = { ...mine, id: 'mine-copy', name: 'Mine copy' };
    mockAPI.themes.duplicate.mockResolvedValueOnce(copy);
    // The refetch after the duplicate never finishes
    mockAPI.themes.list.mockImplementation(() => new Promise<ThemeListEntry[]>(() => undefined));
    const result = await store.getState().duplicateTheme('mine', 'Mine copy', 'follow-palette');
    expect(result.ok).toBe(true);
    expect(store.getState().customThemes).toContainEqual(copy);
    expect(activeThemeFile('mine-copy', null, store.getState().customThemes)).toEqual(copy);
  });

  it('never drafts a built-in theme', () => {
    store.getState().updateThemeDraft({ ...mine, id: 'default-dark' });
    expect(store.getState().themeDraft).toBeNull();
  });

  it('reverts to the theme as it was before the first edit', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'Changed' });
    store.getState().updateThemeDraft({ ...mine, name: 'Changed again' });
    await store.getState().revertThemeEdits('mine');
    expect(mockAPI.themes.save).toHaveBeenLastCalledWith(mine);
    const { themeDraft, customThemes } = store.getState();
    expect(activeThemeFile('mine', themeDraft, customThemes)).toEqual(mine);
  });

  it('reports a failed save and keeps the draft', async () => {
    await store.getState().fetchThemes();
    mockAPI.themes.save.mockRejectedValueOnce(new Error('disk full'));
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().flushThemeSave();
    expect(store.getState().themeSaveStatus).toBe('error');
    expect(store.getState().themeSaveError).toBe('disk full');
    expect(store.getState().themeDraft?.name).toBe('X');
  });

  it('flushes and clears everything when editing ends', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().endThemeEditing();
    expect(mockAPI.themes.save).toHaveBeenCalledTimes(1);
    expect(store.getState().themeDraft).toBeNull();
    expect(store.getState().themeRevertSnapshots).toEqual({});
    expect(store.getState().themeSaveStatus).toBe('idle');
  });

  it('saves a pending draft before renaming, then renames the draft too', async () => {
    await store.getState().fetchThemes();
    mockAPI.themes.rename.mockResolvedValue({ ...mine, name: 'New' });
    store.getState().updateThemeDraft({ ...mine, palette: { ...mine.palette, red: '#ff0000' } });
    const result = await store.getState().renameTheme('mine', 'New');
    expect(result.ok).toBe(true);
    expect(mockAPI.themes.save.mock.invocationCallOrder[0]).toBeLessThan(
      mockAPI.themes.rename.mock.invocationCallOrder[0]
    );
    const { themeDraft, customThemes } = store.getState();
    const painted = activeThemeFile('mine', themeDraft, customThemes);
    expect(painted.name).toBe('New');
    expect(painted.palette.red).toBe('#ff0000');
  });

  it('turns action errors into results', async () => {
    mockAPI.themes.delete.mockRejectedValueOnce(new Error('Theme not found'));
    expect(await store.getState().deleteTheme('gone')).toEqual({
      ok: false,
      error: 'Theme not found',
    });
    mockAPI.themes.duplicate.mockResolvedValueOnce({ ...mine, id: 'mine-copy' });
    expect(await store.getState().duplicateTheme('mine', 'Mine copy', 'follow-palette')).toEqual({
      ok: true,
      data: { ...mine, id: 'mine-copy' },
    });
  });

  it('drops the draft and snapshot of a deleted theme', async () => {
    await store.getState().fetchThemes();
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    await store.getState().deleteTheme('mine');
    expect(store.getState().themeDraft).toBeNull();
    expect(store.getState().themeRevertSnapshots).toEqual({});
  });

  it('does not let an armed autosave re-create a deleted theme', async () => {
    await store.getState().fetchThemes();
    let finishDelete: () => void = () => undefined;
    mockAPI.themes.delete.mockImplementationOnce(
      () => new Promise<void>((r) => (finishDelete = r))
    );
    store.getState().updateThemeDraft({ ...mine, name: 'X' });
    const deleting = store.getState().deleteTheme('mine');
    await vi.advanceTimersByTimeAsync(500);
    finishDelete();
    await deleting;
    expect(mockAPI.themes.save).not.toHaveBeenCalled();
    expect(store.getState().customThemes.some((t) => t.id === 'mine')).toBe(false);
    expect(store.getState().themeDraft).toBeNull();
  });
});
