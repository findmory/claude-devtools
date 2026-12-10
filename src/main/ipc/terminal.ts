/**
 * IPC Handlers for the embedded terminal panel.
 *
 * Local Electron mode only. Not exposed over the HTTP server.
 */

import { createLogger } from '@shared/utils/logger';
import { type IpcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { isAbsolute } from 'path';

import { TerminalManager } from '../services/terminal';

const logger = createLogger('IPC:terminal');

// Channel constants (mirrored from preload/constants/ipcChannels.ts to respect module boundaries)
const TERMINAL_CREATE = 'terminal:create';
const TERMINAL_WRITE = 'terminal:write';
const TERMINAL_RESIZE = 'terminal:resize';
const TERMINAL_KILL = 'terminal:kill';
const TERMINAL_DATA = 'terminal:data';
const TERMINAL_EXIT = 'terminal:exit';

type IpcResult<T = void> = { success: true; data?: T } | { success: false; error: string };

const INVALID: IpcResult<never> = { success: false, error: 'Invalid arguments' };
const MAX_WRITE = 1_000_000;

const manager = new TerminalManager();

/** Terminal ids owned by each renderer, so a reload or close kills its shells. */
const owned = new Map<WebContents, Set<string>>();

function trackOwner(sender: WebContents, id: string): void {
  let ids = owned.get(sender);
  if (!ids) {
    ids = new Set();
    owned.set(sender, ids);
    const release = (): void => {
      for (const termId of owned.get(sender) ?? []) manager.kill(termId);
      owned.delete(sender);
    };
    sender.once('destroyed', release);
    // A reload starts a fresh renderer that knows nothing of the old shells
    sender.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) release();
    });
  }
  ids.add(id);
}

function isDimension(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 1000;
}

function isTerminalId(value: unknown): value is string {
  return typeof value === 'string' && /^term-\d{1,9}$/.test(value);
}

function send(sender: WebContents, channel: string, payload: unknown): void {
  if (!sender.isDestroyed()) sender.send(channel, payload);
}

export function registerTerminalHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(
    TERMINAL_CREATE,
    (event: IpcMainInvokeEvent, cwd: unknown, cols: unknown, rows: unknown): IpcResult<string> => {
      if (
        typeof cwd !== 'string' ||
        cwd.length > 4096 ||
        !isDimension(cols) ||
        !isDimension(rows)
      ) {
        return INVALID;
      }
      if (!isAbsolute(cwd)) return { success: false, error: 'Working directory must be absolute' };
      const sender = event.sender;
      try {
        const id = manager.create({
          cwd,
          cols,
          rows,
          onData: (data) => send(sender, TERMINAL_DATA, { id, data }),
          onExit: (exitCode) => {
            owned.get(sender)?.delete(id);
            send(sender, TERMINAL_EXIT, { id, exitCode });
          },
        });
        trackOwner(sender, id);
        return { success: true, data: id };
      } catch (error) {
        logger.error('terminal create failed', error);
        return { success: false, error: error instanceof Error ? error.message : String(error) };
      }
    }
  );

  ipcMain.handle(TERMINAL_WRITE, (_e, id: unknown, data: unknown): IpcResult => {
    if (!isTerminalId(id) || typeof data !== 'string' || data.length > MAX_WRITE) return INVALID;
    manager.write(id, data);
    return { success: true };
  });

  ipcMain.handle(TERMINAL_RESIZE, (_e, id: unknown, cols: unknown, rows: unknown): IpcResult => {
    if (!isTerminalId(id) || !isDimension(cols) || !isDimension(rows)) return INVALID;
    manager.resize(id, cols, rows);
    return { success: true };
  });

  ipcMain.handle(TERMINAL_KILL, (_e, id: unknown): IpcResult => {
    if (!isTerminalId(id)) return INVALID;
    manager.kill(id);
    return { success: true };
  });

  logger.info('Terminal handlers registered');
}

export function removeTerminalHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(TERMINAL_CREATE);
  ipcMain.removeHandler(TERMINAL_WRITE);
  ipcMain.removeHandler(TERMINAL_RESIZE);
  ipcMain.removeHandler(TERMINAL_KILL);
  manager.killAll();
  owned.clear();
}
