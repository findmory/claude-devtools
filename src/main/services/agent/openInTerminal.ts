/**
 * Open a session in the user's terminal with `claude --resume`.
 *
 * Used for commands that need Claude Code's full-screen UI. Writes a
 * self-deleting `.command` script and opens it, so it runs in the user's
 * default terminal app without needing macOS automation permission.
 */

import { execFile } from 'child_process';
import { chmod, mkdir, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

/** Quote a value for POSIX shells. */
export function shellQuote(value: string): string {
  const escaped = value.replace(/'/g, "'\\''");
  return `'${escaped}'`;
}

export function buildTerminalScript(options: {
  cwd: string;
  sessionId: string;
  executable?: string;
  prompt?: string;
}): string {
  const claude = options.executable ? shellQuote(options.executable) : 'claude';
  const prompt = options.prompt ? ` ${shellQuote(options.prompt)}` : '';
  return [
    '#!/bin/zsh -l',
    'rm -f -- "$0"',
    `cd ${shellQuote(options.cwd)} || exit 1`,
    `exec ${claude} --resume ${shellQuote(options.sessionId)}${prompt}`,
    '',
  ].join('\n');
}

export async function openSessionInTerminal(options: {
  cwd: string;
  sessionId: string;
  executable?: string;
  prompt?: string;
}): Promise<void> {
  if (process.platform !== 'darwin') {
    throw new Error('Open in Terminal is only supported on macOS');
  }
  const dir = join(tmpdir(), 'claude-devtools');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `resume-${options.sessionId}-${Date.now()}.command`);
  await writeFile(file, buildTerminalScript(options), { mode: 0o700 });
  await chmod(file, 0o700);
  await new Promise<void>((resolve, reject) => {
    execFile('/usr/bin/open', [file], (error) => {
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}
