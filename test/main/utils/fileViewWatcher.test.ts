/**
 * Tests for the file viewer's single-file watcher.
 * Uses real fs events, so it waits on real time.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileViewWatchRegistry } from '../../../src/main/utils/fileViewWatcher';

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('FileViewWatchRegistry', () => {
  let dir: string;
  let file: string;
  let registry: FileViewWatchRegistry;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fv-watch-'));
    file = path.join(dir, 'notes.md');
    fs.writeFileSync(file, 'one');
    registry = new FileViewWatchRegistry();
  });

  afterEach(() => {
    registry.unwatchAll();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('calls back once for a burst of writes', async () => {
    const onChange = vi.fn();
    expect(registry.watch(file, onChange)).not.toBeNull();
    await settle(50);

    fs.writeFileSync(file, 'two');
    fs.writeFileSync(file, 'three');
    fs.writeFileSync(file, 'four');

    await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 2000 });
    await settle(300);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps working after a rename-over save', async () => {
    const onChange = vi.fn();
    registry.watch(file, onChange);
    await settle(50);

    const temp = path.join(dir, 'notes.md.tmp');
    fs.writeFileSync(temp, 'two');
    fs.renameSync(temp, file);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), { timeout: 2000 });
    await settle(200);

    fs.writeFileSync(temp, 'three');
    fs.renameSync(temp, file);
    await vi.waitFor(() => expect(onChange.mock.calls.length).toBeGreaterThanOrEqual(2), {
      timeout: 2000,
    });
  });

  it('ignores other files in the folder', async () => {
    const onChange = vi.fn();
    registry.watch(file, onChange);
    // macOS can report the setup write from beforeEach just after the watch starts
    await settle(300);
    onChange.mockClear();

    fs.writeFileSync(path.join(dir, 'other.md'), 'x');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops calling back after unwatch', async () => {
    const onChange = vi.fn();
    const id = registry.watch(file, onChange);
    await settle(50);

    registry.unwatch(id!);
    expect(registry.size).toBe(0);
    fs.writeFileSync(file, 'two');
    await settle(400);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('returns null when the folder does not exist', () => {
    expect(registry.watch(path.join(dir, 'missing', 'x.md'), vi.fn())).toBeNull();
  });
});
