/**
 * ThemeStore against a real temp folder. The watcher test waits on real fs events.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ThemeStore } from '../../../../src/main/services/infrastructure/ThemeStore';

import type { ThemeFile } from '../../../../src/shared/theme/types';

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const mine: ThemeFile = {
  $schema: 'claude-devtools-theme/v1',
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
  roles: { accent: 'pink', '--prose-body': '#eeeeee' },
};

describe('ThemeStore', () => {
  let dir: string;
  let store: ThemeStore;

  beforeEach(() => {
    dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'themes-')), 'claude-devtools-themes');
    store = new ThemeStore(dir);
  });

  afterEach(() => {
    store.unwatch();
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  });

  const write = (name: string, content: string): void => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };

  it('lists only built-ins when the folder does not exist', async () => {
    const ids = (await store.list()).map((e) => e.id);
    expect(ids).toEqual([
      'default-dark',
      'default-light',
      'dark-2026',
      'light-2026',
      'dracula-classic',
    ]);
  });

  it('saves atomically and lists the theme with swatches', async () => {
    const saved = await store.save(mine);
    expect(saved).toEqual({ success: true, data: mine });
    expect(fs.readdirSync(dir)).toEqual(['mine.json']);
    const entry = (await store.list()).find((e) => e.id === 'mine');
    expect(entry).toMatchObject({ name: 'Mine', builtIn: false });
    expect(entry?.swatches[0]).toBe('#101010');
    expect(entry?.errors).toBeUndefined();
    expect(await store.get('mine')).toEqual(mine);
  });

  it('rejects built-in ids and invalid themes on save', async () => {
    expect(await store.save({ ...mine, id: 'default-dark' })).toEqual({
      success: false,
      error: '"default-dark" is a built-in theme and can\'t be overwritten',
    });
    expect(await store.save({ name: 'x', palette: {} })).toEqual({
      success: false,
      error: 'palette.background is required; palette.foreground is required',
    });
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('lists broken files with errors instead of throwing', async () => {
    write('broken.json', '{ nope');
    write('Bad Name.json', JSON.stringify(mine));
    write('default-light.json', JSON.stringify(mine));
    write('no-bg.json', JSON.stringify({ name: 'No bg', palette: { foreground: '#fff' } }));
    write('notes.txt', 'ignored');
    const custom = (await store.list()).filter((e) => !e.builtIn);
    expect(custom).toEqual([
      {
        id: 'Bad Name',
        name: 'Bad Name.json',
        builtIn: false,
        swatches: [],
        errors: ['File name "Bad Name.json" is not a valid theme id (a-z, 0-9, -)'],
      },
      {
        id: 'broken',
        name: 'broken.json',
        builtIn: false,
        swatches: [],
        errors: ['Could not read file: not valid JSON'],
      },
      {
        id: 'default-light',
        name: 'default-light.json',
        builtIn: false,
        swatches: [],
        errors: ['"default-light" is a built-in theme id. Rename the file to use it.'],
      },
      {
        id: 'no-bg',
        name: 'no-bg.json',
        builtIn: false,
        swatches: [],
        errors: ['palette.background is required'],
      },
    ]);
    expect(await store.get('broken')).toBeNull();
  });

  it('uses the file name as the id and warns when the file says otherwise', async () => {
    write('renamed.json', JSON.stringify({ ...mine, roles: { bogus: '#000' } }));
    const entry = (await store.list()).find((e) => e.id === 'renamed');
    expect(entry?.name).toBe('Mine');
    expect(entry?.errors).toEqual([
      'roles.bogus: unknown role ignored',
      'id "mine" differs from the file name; using "renamed"',
    ]);
    expect((await store.get('renamed'))?.id).toBe('renamed');
  });

  it('renames in place and keeps the id', async () => {
    await store.save(mine);
    const r = await store.rename('mine', '  Mine Two ');
    expect(r.data?.name).toBe('Mine Two');
    expect(r.data?.id).toBe('mine');
    expect(fs.readdirSync(dir)).toEqual(['mine.json']);
    expect((await store.rename('default-dark', 'x')).success).toBe(false);
    expect((await store.rename('missing', 'x')).error).toBe('Theme not found');
  });

  it('deletes custom themes only', async () => {
    await store.save(mine);
    expect(await store.delete('mine')).toEqual({ success: true, data: null });
    expect(fs.readdirSync(dir)).toEqual([]);
    expect((await store.delete('dracula-classic')).success).toBe(false);
    expect((await store.delete('mine')).success).toBe(false);
  });

  it('duplicates following the palette (drops pins) or exactly', async () => {
    const follow = await store.duplicate('default-dark', 'My Dark', 'follow-palette');
    expect(follow.data?.id).toBe('my-dark');
    const followRoles = Object.keys(follow.data?.roles ?? {});
    expect(followRoles.some((k) => k.startsWith('--'))).toBe(false);
    expect(followRoles).toContain('ansi.black');

    const exact = await store.duplicate('default-dark', 'My Dark', 'exact');
    expect(exact.data?.id).toBe('my-dark-2');
    expect(exact.data?.roles).toEqual((await store.get('default-dark'))?.roles);

    const copyOfCopy = await store.duplicate('my-dark', 'Default Dark', 'exact');
    expect(copyOfCopy.data?.id).toBe('default-dark-2');
    expect((await store.duplicate('missing', 'x', 'exact')).error).toBe('Theme not found');
  });

  it('imports VS Code text under a fresh id', async () => {
    const text =
      '{ "name": "Mine", "colors": { "editor.background": "#000000", "editor.foreground": "#ffffff", }, }';
    await store.save(mine);
    const r = await store.importText(text);
    expect(r.ok && r.theme.id).toBe('mine-2');
    expect(fs.existsSync(path.join(dir, 'mine-2.json'))).toBe(true);
    expect(await store.importText('{"hello": 1}')).toEqual({
      ok: false,
      errors: ['Not a theme file.'],
      warnings: [],
    });
  });

  it('never picks an id that matches an existing file name ignoring case', async () => {
    write('Foo.json', JSON.stringify({ ...mine, id: 'Foo', name: 'Foo' }));
    const text =
      '{ "name": "foo", "colors": { "editor.background": "#000000", "editor.foreground": "#ffffff" } }';
    const r = await store.importText(text);
    expect(r.ok && r.theme.id).not.toBe('foo');
    expect((await store.list()).some((e) => e.id === 'Foo')).toBe(true);
    await store.save(mine);
    const copy = await store.duplicate('mine', 'foo', 'exact');
    expect(copy.error).toBeUndefined();
    expect(copy.theme?.id).not.toBe('foo');
  });

  it('exports native JSON to a chosen path', async () => {
    const out = path.join(path.dirname(dir), 'out.json');
    expect(await store.exportTo('dracula-classic', out)).toEqual({ success: true, data: out });
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).name).toBe('Dracula Classic');
  });

  it('reports a burst of folder changes once', async () => {
    const onChange = vi.fn();
    expect(store.watch(onChange)).toBe(true);
    await settle(50);
    await store.save(mine);
    await store.save({ ...mine, name: 'Again' });
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 2000 });
    await settle(300);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores non-JSON files in the folder', async () => {
    const onChange = vi.fn();
    store.watch(onChange);
    await settle(50);
    write('notes.txt', 'x');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });
});
