/**
 * IPC Handlers for driving Claude Code sessions via the Claude Agent SDK.
 *
 * Local Electron mode only. Not exposed over the HTTP server.
 */

import { createLogger } from '@shared/utils/logger';
import { BrowserWindow, type IpcMain, Notification } from 'electron';
import { isAbsolute } from 'path';

import {
  AgentSessionManager,
  FileSearch,
  openSessionInTerminal,
  resolveClaudeExecutable,
  SessionRegistry,
} from '../services/agent';

import type { AgentPromptInput } from '@shared/types/api';

const logger = createLogger('IPC:agent');

// Channel constants (mirrored from preload/constants/ipcChannels.ts to respect module boundaries)
const AGENT_SEND_PROMPT = 'agent:sendPrompt';
const AGENT_INTERRUPT = 'agent:interrupt';
const AGENT_RESPOND_PERMISSION = 'agent:respondPermission';
const AGENT_GET_STATE = 'agent:getState';
const AGENT_CLOSE_SESSION = 'agent:closeSession';
const AGENT_GET_COMMANDS = 'agent:getCommands';
const AGENT_SEARCH_FILES = 'agent:searchFiles';
const AGENT_OPEN_IN_TERMINAL = 'agent:openInTerminal';
const AGENT_NOTIFY = 'agent:notify';
const AGENT_STATUS = 'agent:status';
const AGENT_PERMISSION = 'agent:permission';
const AGENT_PERMISSION_RESOLVED = 'agent:permissionResolved';
const AGENT_FOCUS_SESSION = 'agent:focusSession';

const registry = new SessionRegistry();
const manager = new AgentSessionManager({
  resolveExecutable: resolveClaudeExecutable,
  registry,
});

const fileSearch = new FileSearch();

let lastExternal = new Set<string>();
registry.on('change', (next) => {
  manager.notifyRunningElsewhereChanged(new Set([...lastExternal, ...next]));
  lastExternal = new Set(next);
});

function getMainWindow(): BrowserWindow | null {
  const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
  return win ?? null;
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

manager.on('status', (status) => broadcast(AGENT_STATUS, status));
manager.on('permission', (request) => broadcast(AGENT_PERMISSION, request));
manager.on('permissionResolved', (data) => broadcast(AGENT_PERMISSION_RESOLVED, data));

type IpcResult<T = void> = { success: true; data?: T } | { success: false; error: string };

function fail(error: unknown): { success: false; error: string } {
  return { success: false, error: error instanceof Error ? error.message : String(error) };
}

function isString(value: unknown, maxLength = 10_000): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isPromptInput(value: unknown): value is AgentPromptInput {
  if (typeof value !== 'object' || value === null) return false;
  const { text, images } = value as Partial<AgentPromptInput>;
  if (!isString(text, 1_000_000)) return false;
  return images === undefined || (Array.isArray(images) && images.length <= 20);
}

export function registerAgentHandlers(ipcMain: IpcMain): void {
  registry.start();

  ipcMain.handle(
    AGENT_SEND_PROMPT,
    async (_e, sessionId: unknown, cwd: unknown, input: unknown): Promise<IpcResult> => {
      if (!isString(sessionId) || !isString(cwd) || !isPromptInput(input)) {
        return { success: false, error: 'Invalid arguments' };
      }
      try {
        await manager.sendPrompt(sessionId, cwd, input);
        return { success: true };
      } catch (error) {
        logger.error('sendPrompt failed', error);
        return fail(error);
      }
    }
  );

  ipcMain.handle(AGENT_INTERRUPT, async (_e, sessionId: unknown): Promise<IpcResult> => {
    if (!isString(sessionId)) return { success: false, error: 'Invalid arguments' };
    await manager.interrupt(sessionId);
    return { success: true };
  });

  ipcMain.handle(AGENT_RESPOND_PERMISSION, (_e, requestId: unknown, allow: unknown): IpcResult => {
    if (!isString(requestId) || typeof allow !== 'boolean') {
      return { success: false, error: 'Invalid arguments' };
    }
    manager.respondPermission(requestId, allow);
    return { success: true };
  });

  ipcMain.handle(AGENT_GET_STATE, async (_e, sessionId: unknown) => {
    if (!isString(sessionId)) return { success: false, error: 'Invalid arguments' };
    await registry.refresh();
    return {
      success: true,
      data: {
        status: manager.getStatus(sessionId),
        permissions: manager.getPendingPermissions(sessionId),
      },
    };
  });

  ipcMain.handle(AGENT_GET_COMMANDS, async (_e, sessionId: unknown, cwd: unknown) => {
    if (!isString(sessionId) || !isString(cwd))
      return { success: false, error: 'Invalid arguments' };
    try {
      return { success: true, data: await manager.getCommands(sessionId, cwd) };
    } catch (error) {
      logger.error('getCommands failed', error);
      return fail(error);
    }
  });

  ipcMain.handle(AGENT_SEARCH_FILES, async (_e, cwd: unknown, query: unknown) => {
    if (!isString(cwd) || !isString(query, 500))
      return { success: false, error: 'Invalid arguments' };
    if (!isAbsolute(cwd)) return { success: false, error: 'Working directory must be absolute' };
    try {
      return { success: true, data: await fileSearch.search(cwd, query) };
    } catch (error) {
      return fail(error);
    }
  });

  ipcMain.handle(
    AGENT_OPEN_IN_TERMINAL,
    async (_e, sessionId: unknown, cwd: unknown, prompt: unknown): Promise<IpcResult> => {
      if (
        !isString(sessionId) ||
        !isString(cwd) ||
        (prompt !== undefined && !isString(prompt, 10_000))
      ) {
        return { success: false, error: 'Invalid arguments' };
      }
      try {
        // Hand over: the terminal process takes the session, so stop ours first.
        manager.closeSession(sessionId);
        await openSessionInTerminal({
          cwd,
          sessionId,
          prompt,
          executable: await resolveClaudeExecutable(),
        });
        return { success: true };
      } catch (error) {
        logger.error('openInTerminal failed', error);
        return fail(error);
      }
    }
  );

  ipcMain.handle(AGENT_CLOSE_SESSION, (_e, sessionId: unknown): IpcResult => {
    if (!isString(sessionId)) return { success: false, error: 'Invalid arguments' };
    manager.closeSession(sessionId);
    return { success: true };
  });

  ipcMain.handle(
    AGENT_NOTIFY,
    (_e, sessionId: unknown, title: unknown, body: unknown): IpcResult => {
      if (!isString(sessionId) || !isString(title, 200) || !isString(body, 1000)) {
        return { success: false, error: 'Invalid arguments' };
      }
      if (!Notification.isSupported()) return { success: true };
      const notification = new Notification({ title, body });
      notification.on('click', () => {
        const win = getMainWindow();
        if (!win) return;
        win.show();
        win.focus();
        win.webContents.send(AGENT_FOCUS_SESSION, sessionId);
      });
      notification.show();
      return { success: true };
    }
  );

  logger.info('Agent handlers registered');
}

export function removeAgentHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(AGENT_SEND_PROMPT);
  ipcMain.removeHandler(AGENT_INTERRUPT);
  ipcMain.removeHandler(AGENT_RESPOND_PERMISSION);
  ipcMain.removeHandler(AGENT_GET_STATE);
  ipcMain.removeHandler(AGENT_CLOSE_SESSION);
  ipcMain.removeHandler(AGENT_GET_COMMANDS);
  ipcMain.removeHandler(AGENT_SEARCH_FILES);
  ipcMain.removeHandler(AGENT_OPEN_IN_TERMINAL);
  ipcMain.removeHandler(AGENT_NOTIFY);
  manager.closeAll();
  registry.stop();
}
