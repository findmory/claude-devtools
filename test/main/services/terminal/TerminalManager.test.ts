import { homedir, tmpdir } from 'os';

import { describe, expect, it, vi } from 'vitest';

import {
  buildTerminalEnv,
  resolveTerminalCwd,
  type SpawnPty,
  TerminalManager,
} from '@main/services/terminal';

import type { IPty } from 'node-pty';

function fakePty() {
  let dataCb: ((d: string) => void) | null = null;
  let exitCb: ((e: { exitCode: number }) => void) | null = null;
  const pty = {
    onData: vi.fn((cb: (d: string) => void) => {
      dataCb = cb;
    }),
    onExit: vi.fn((cb: (e: { exitCode: number }) => void) => {
      exitCb = cb;
    }),
    write: vi.fn(),
    resize: vi.fn(),
    kill: vi.fn(),
  };
  return {
    pty: pty as unknown as IPty,
    raw: pty,
    emitData: (d: string) => dataCb?.(d),
    emitExit: (code: number) => exitCb?.({ exitCode: code }),
  };
}

describe('TerminalManager', () => {
  it('spawns a login shell in the given cwd and forwards output', () => {
    const fake = fakePty();
    const spawn = vi.fn<SpawnPty>(() => fake.pty);
    const manager = new TerminalManager({ spawn, shell: '/bin/zsh' });
    const onData = vi.fn();
    const cwd = tmpdir();

    const id = manager.create({ cwd, cols: 80, rows: 24, onData, onExit: vi.fn() });

    const [file, args, options] = spawn.mock.calls[0];
    expect(file).toBe('/bin/zsh');
    if (process.platform !== 'win32') expect(args).toEqual(['-l']);
    expect(options).toMatchObject({ cwd, cols: 80, rows: 24, name: 'xterm-256color' });
    fake.emitData('hello');
    expect(onData).toHaveBeenCalledWith('hello');
    expect(manager.has(id)).toBe(true);
  });

  it('routes write, resize and kill to the right pty', () => {
    const a = fakePty();
    const b = fakePty();
    const spawn = vi.fn<SpawnPty>().mockReturnValueOnce(a.pty).mockReturnValueOnce(b.pty);
    const manager = new TerminalManager({ spawn, shell: 'sh' });
    const base = { cwd: tmpdir(), cols: 80, rows: 24, onData: vi.fn(), onExit: vi.fn() };
    const idA = manager.create(base);
    const idB = manager.create(base);

    manager.write(idB, 'ls\r');
    manager.resize(idA, 100, 30);
    manager.kill(idA);

    expect(b.raw.write).toHaveBeenCalledWith('ls\r');
    expect(a.raw.write).not.toHaveBeenCalled();
    expect(a.raw.resize).toHaveBeenCalledWith(100, 30);
    expect(a.raw.kill).toHaveBeenCalled();
    expect(manager.has(idA)).toBe(false);
    expect(manager.has(idB)).toBe(true);
  });

  it('forgets a terminal when its shell exits', () => {
    const fake = fakePty();
    const manager = new TerminalManager({ spawn: () => fake.pty, shell: 'sh' });
    const onExit = vi.fn();
    const id = manager.create({ cwd: tmpdir(), cols: 80, rows: 24, onData: vi.fn(), onExit });

    fake.emitExit(3);

    expect(onExit).toHaveBeenCalledWith(3);
    expect(manager.has(id)).toBe(false);
  });

  it('killAll stops every shell', () => {
    const a = fakePty();
    const b = fakePty();
    const spawn = vi.fn<SpawnPty>().mockReturnValueOnce(a.pty).mockReturnValueOnce(b.pty);
    const manager = new TerminalManager({ spawn, shell: 'sh' });
    const base = { cwd: tmpdir(), cols: 80, rows: 24, onData: vi.fn(), onExit: vi.fn() };
    manager.create(base);
    manager.create(base);

    manager.killAll();

    expect(a.raw.kill).toHaveBeenCalled();
    expect(b.raw.kill).toHaveBeenCalled();
  });
});

describe('resolveTerminalCwd', () => {
  it('keeps an existing directory', () => {
    expect(resolveTerminalCwd(tmpdir())).toBe(tmpdir());
  });

  it('falls back to home for a missing directory', () => {
    expect(resolveTerminalCwd('/definitely/not/a/real/dir')).toBe(homedir());
  });
});

describe('buildTerminalEnv', () => {
  it('drops Electron vars and sets TERM', () => {
    const env = buildTerminalEnv({ PATH: '/bin', ELECTRON_RUN_AS_NODE: '1', TERM: 'dumb' });
    expect(env.PATH).toBe('/bin');
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(env.TERM).toBe('xterm-256color');
  });
});
