/**
 * Locates the user's installed `claude` CLI so the app runs the same Claude Code
 * version as the terminal. Falls back to the Agent SDK's bundled binary when no
 * installed CLI is found.
 */

import { createLogger } from '@shared/utils/logger';
import { execFile } from 'child_process';
import { accessSync, constants as fsConstants, statSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const logger = createLogger('Service:claudeBinary');

const SHELL_LOOKUP_TIMEOUT_MS = 5000;

/** Common install locations, checked when the login-shell lookup finds nothing. */
export function getFallbackClaudePaths(home: string = homedir()): string[] {
  return [
    join(home, '.local', 'bin', 'claude'),
    join(home, '.claude', 'local', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ];
}

/**
 * Extract the CLI path from `command -v claude` output run in an interactive
 * login shell. Shell startup files can print noise (version managers, banners),
 * so take the last line that is an absolute path. Returns null when none is found.
 */
export function parseShellLookupOutput(output: string): string | null {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('/'));
  return lines.length > 0 ? lines[lines.length - 1] : null;
}

function isExecutableFile(filePath: string): boolean {
  try {
    if (!statSync(filePath).isFile()) return false;
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function lookupViaLoginShell(): Promise<string | null> {
  if (process.platform === 'win32') return Promise.resolve(null);
  const shell = process.env.SHELL || '/bin/zsh';
  return new Promise((resolve) => {
    execFile(
      shell,
      ['-l', '-i', '-c', 'command -v claude'],
      { timeout: SHELL_LOOKUP_TIMEOUT_MS, env: process.env },
      (_error, stdout) => {
        // Interactive shells can exit non-zero after printing a valid path; use stdout either way.
        resolve(parseShellLookupOutput(String(stdout ?? '')));
      }
    );
  });
}

let cached: Promise<string | undefined> | null = null;

/**
 * Resolve the installed `claude` executable once per app run.
 * Resolves to undefined when none is found, which makes the SDK use its bundled binary.
 */
export function resolveClaudeExecutable(): Promise<string | undefined> {
  cached ??= (async () => {
    const fromShell = await lookupViaLoginShell();
    const candidates = [...(fromShell ? [fromShell] : []), ...getFallbackClaudePaths()];
    const found = candidates.find(isExecutableFile);
    if (found) {
      logger.info(`Using installed Claude Code CLI: ${found}`);
    } else {
      logger.info('No installed Claude Code CLI found; using the Agent SDK bundled binary');
    }
    return found;
  })();
  return cached;
}
