import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const electron = vi.hoisted(() => ({
  windows: [] as { isDestroyed: () => boolean; webContents: { send: ReturnType<typeof vi.fn> } }[],
  showOpenDialog: vi.fn(),
  showSaveDialog: vi.fn(),
  showItemInFolder: vi.fn(),
}));

vi.mock('electron', () => ({
  BrowserWindow: {
    getAllWindows: () => electron.windows,
    getFocusedWindow: () => null,
  },
  dialog: { showOpenDialog: electron.showOpenDialog, showSaveDialog: electron.showSaveDialog },
  shell: { showItemInFolder: electron.showItemInFolder },
}));

import {
  initializeThemeHandlers,
  parseDuplicateMode,
  parseThemeId,
  registerThemeHandlers,
  removeThemeHandlers,
} from '../../../src/main/ipc/themes';
import { ThemeStore } from '../../../src/main/services/infrastructure/ThemeStore';

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

describe('themes IPC', () => {
  let root: string;
  let handlers: Map<string, Handler>;
  const ipcMain = {
    handle: (channel: string, fn: Handler) => handlers.set(channel, fn),
    removeHandler: (channel: string) => handlers.delete(channel),
  };
  const call = (channel: string, ...args: unknown[]): Promise<unknown> =>
    handlers.get(channel)!({}, ...args);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'themes-ipc-'));
    handlers = new Map();
    electron.windows = [];
    initializeThemeHandlers(new ThemeStore(path.join(root, 'themes')));
    registerThemeHandlers(ipcMain as never);
  });

  afterEach(() => {
    removeThemeHandlers(ipcMain as never);
    fs.rmSync(root, { recursive: true, force: true });
    vi.mocked(console.warn).mockClear();
  });

  it('registers and removes every channel', () => {
    expect([...handlers.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
      'themes:delete',
      'themes:duplicate',
      'themes:export-file',
      'themes:get',
      'themes:import-file',
      'themes:import-text',
      'themes:list',
      'themes:rename',
      'themes:reveal',
      'themes:save',
    ]);
    removeThemeHandlers(ipcMain as never);
    expect(handlers.size).toBe(0);
  });

  it('reveals any listed theme file and nothing else', async () => {
    const dir = path.join(root, 'themes');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Bad Name.json'), '{}');
    electron.showItemInFolder.mockClear();

    expect(await call('themes:reveal', 'Bad Name')).toEqual({ success: true, data: null });
    expect(electron.showItemInFolder).toHaveBeenCalledWith(path.join(dir, 'Bad Name.json'));

    expect(await call('themes:reveal', 'missing')).toEqual({
      success: false,
      error: 'Theme file not found',
    });
    expect(await call('themes:reveal', 42)).toEqual({ success: false, error: 'Invalid file name' });
    expect(await call('themes:reveal', 'x'.repeat(301))).toEqual({
      success: false,
      error: 'Invalid file name',
    });
    expect(electron.showItemInFolder).toHaveBeenCalledTimes(1);
  });

  it('checks the theme exists before opening the export dialog', async () => {
    electron.showSaveDialog.mockClear();
    expect(await call('themes:export-file', 'nope')).toEqual({
      success: false,
      error: 'Theme not found',
    });
    expect(electron.showSaveDialog).not.toHaveBeenCalled();
  });

  it('validates parameters before touching the store', async () => {
    expect(await call('themes:get', '../etc/passwd')).toBeNull();
    expect(await call('themes:delete', 42)).toEqual({ success: false, error: 'Invalid theme id' });
    expect(await call('themes:rename', 'x', null)).toEqual({
      success: false,
      error: 'Invalid name',
    });
    expect(await call('themes:duplicate', 'default-dark', 'Copy', 'pins-only')).toEqual({
      success: false,
      error: 'Invalid duplicate mode',
    });
    expect(await call('themes:save', 'not an object')).toEqual({
      success: false,
      error: 'Invalid theme',
    });
    expect(await call('themes:import-text', 5)).toEqual({
      ok: false,
      errors: ['Theme text must be a string'],
      warnings: [],
    });
  });

  it('duplicates in both modes through IPC', async () => {
    const follow = (await call('themes:duplicate', 'default-dark', 'Copy', 'follow-palette')) as {
      data: { id: string; roles: Record<string, string> };
    };
    expect(follow.data.id).toBe('copy');
    expect(Object.keys(follow.data.roles).some((k) => k.startsWith('--'))).toBe(false);
    const exact = (await call('themes:duplicate', 'default-dark', 'Copy', 'exact')) as {
      data: { id: string; roles: Record<string, string> };
    };
    expect(exact.data.id).toBe('copy-2');
    expect(Object.keys(exact.data.roles).some((k) => k.startsWith('--'))).toBe(true);
  });

  it('returns null when the import dialog is cancelled', async () => {
    electron.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await call('themes:import-file')).toBeNull();
  });

  it('imports the picked file', async () => {
    const file = path.join(root, 'theme.jsonc');
    fs.writeFileSync(
      file,
      '{ "name": "Picked", "colors": { "editor.background": "#000", "editor.foreground": "#fff" } }'
    );
    electron.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [file] });
    const result = (await call('themes:import-file')) as { ok: boolean; theme: { id: string } };
    expect(result.ok).toBe(true);
    expect(result.theme.id).toBe('picked');
  });

  it('exports through the save dialog', async () => {
    const out = path.join(root, 'out.json');
    electron.showSaveDialog.mockResolvedValue({ canceled: false, filePath: out });
    expect(await call('themes:export-file', 'light-2026')).toEqual({ success: true, data: out });
    expect(electron.showSaveDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: 'light-2026.json' })
    );
    electron.showSaveDialog.mockResolvedValue({ canceled: true, filePath: '' });
    expect(await call('themes:export-file', 'light-2026')).toEqual({ success: true, data: null });
  });

  it('sends themes:changed to every window when the folder changes', async () => {
    const send = vi.fn();
    electron.windows = [{ isDestroyed: () => false, webContents: { send } }];
    await new Promise((r) => setTimeout(r, 50));
    await call('themes:save', {
      name: 'Live',
      palette: { background: '#000000', foreground: '#ffffff' },
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledWith('themes:changed'), { timeout: 2000 });
  });
});

describe('parameter parsers', () => {
  it('accept only valid ids and modes', () => {
    expect(parseThemeId('my-theme')).toBe('my-theme');
    expect(parseThemeId('My Theme')).toBeNull();
    expect(parseDuplicateMode('exact')).toBe('exact');
    expect(parseDuplicateMode('follow-palette')).toBe('follow-palette');
    expect(parseDuplicateMode('copy')).toBeNull();
  });
});
