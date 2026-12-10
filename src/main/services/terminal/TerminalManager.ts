/**
 * TerminalManager - owns the interactive shells shown in the right-hand panel.
 *
 * Each terminal is a login shell running in a pseudo-terminal (node-pty).
 * Output and exit events are forwarded to whoever created the terminal via
 * the `onData` / `onExit` callbacks given to `create()`.
 */

import { chmodSync, existsSync, statSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';

import type * as NodePty from 'node-pty';
import type { IPty } from 'node-pty';

export interface TerminalSpawnOptions {
  name: string;
  cols: number;
  rows: number;
  cwd: string;
  env: Record<string, string>;
}

export type SpawnPty = (file: string, args: string[], options: TerminalSpawnOptions) => IPty;

export interface TerminalCreateOptions {
  cwd: string;
  cols: number;
  rows: number;
  onData: (data: string) => void;
  onExit: (exitCode: number) => void;
}

/** Env vars Electron sets that would confuse programs started from the shell. */
const STRIPPED_ENV = [
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_NO_ATTACH_CONSOLE',
  'ELECTRON_ENABLE_LOGGING',
];

function defaultShell(): string {
  if (process.platform === 'win32') return process.env.COMSPEC ?? 'powershell.exe';
  return process.env.SHELL ?? '/bin/zsh';
}

/** Use cwd when it is an existing directory, otherwise the home directory. */
export function resolveTerminalCwd(cwd: string): string {
  try {
    if (statSync(cwd).isDirectory()) return cwd;
  } catch {
    // Missing or unreadable: fall through to home
  }
  return homedir();
}

export function buildTerminalEnv(source: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && !STRIPPED_ENV.includes(key)) env[key] = value;
  }
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  return env;
}

/**
 * node-pty's macOS spawn-helper must be executable. The npm tarball ships the
 * x64 copy without the exec bit, so fix it up before the first spawn.
 */
function ensureSpawnHelperExecutable(): void {
  if (process.platform !== 'darwin') return;
  try {
    const ptyRoot = dirname(require.resolve('node-pty/package.json'));
    // Packaged apps load node-pty from app.asar.unpacked
    const root = ptyRoot.replace('app.asar', 'app.asar.unpacked');
    const helper = join(root, 'prebuilds', `darwin-${process.arch}`, 'spawn-helper');
    if (existsSync(helper)) chmodSync(helper, 0o755);
  } catch {
    // Best effort: spawn reports its own error if the helper is unusable
  }
}

function loadNodePty(): SpawnPty {
  ensureSpawnHelperExecutable();
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- native module, loaded on first use
  const pty = require('node-pty') as typeof NodePty;
  return (file, args, options) => pty.spawn(file, args, options);
}

export class TerminalManager {
  private readonly terminals = new Map<string, IPty>();
  private nextId = 1;
  private spawnPty: SpawnPty | null;
  private readonly shell: string;

  constructor(options: { spawn?: SpawnPty; shell?: string } = {}) {
    this.spawnPty = options.spawn ?? null;
    this.shell = options.shell ?? defaultShell();
  }

  /** Start a shell in cwd (or home if cwd is gone). Returns the terminal id. */
  create(options: TerminalCreateOptions): string {
    this.spawnPty ??= loadNodePty();
    const id = `term-${this.nextId++}`;
    const args = process.platform === 'win32' ? [] : ['-l'];
    const pty = this.spawnPty(this.shell, args, {
      name: 'xterm-256color',
      cols: options.cols,
      rows: options.rows,
      cwd: resolveTerminalCwd(options.cwd),
      env: buildTerminalEnv(process.env),
    });
    this.terminals.set(id, pty);
    pty.onData(options.onData);
    pty.onExit(({ exitCode }) => {
      this.terminals.delete(id);
      options.onExit(exitCode);
    });
    return id;
  }

  write(id: string, data: string): void {
    this.terminals.get(id)?.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    try {
      this.terminals.get(id)?.resize(cols, rows);
    } catch {
      // The pty can exit between the lookup and the resize
    }
  }

  kill(id: string): void {
    const pty = this.terminals.get(id);
    if (!pty) return;
    this.terminals.delete(id);
    try {
      pty.kill();
    } catch {
      // Already gone
    }
  }

  killAll(): void {
    for (const id of [...this.terminals.keys()]) this.kill(id);
  }

  has(id: string): boolean {
    return this.terminals.has(id);
  }
}
