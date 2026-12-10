/**
 * IPC Handlers for sending prompts to sessions via the Claude Agent SDK (POC).
 *
 * Local Electron mode only. Not exposed over the HTTP server.
 */

import { createLogger } from '@shared/utils/logger';
import { BrowserWindow, type IpcMain } from 'electron';

import { AgentSessionManager } from '../services/agent';

const logger = createLogger('IPC:agent');

// Channel constants (mirrored from preload/constants/ipcChannels.ts to respect module boundaries)
const AGENT_SEND_PROMPT = 'agent:sendPrompt';
const AGENT_INTERRUPT = 'agent:interrupt';
const AGENT_RESPOND_PERMISSION = 'agent:respondPermission';
const AGENT_GET_STATE = 'agent:getState';
const AGENT_STATUS = 'agent:status';
const AGENT_PERMISSION = 'agent:permission';
const AGENT_PERMISSION_RESOLVED = 'agent:permissionResolved';

const manager = new AgentSessionManager();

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

export function registerAgentHandlers(ipcMain: IpcMain): void {
  ipcMain.handle(
    AGENT_SEND_PROMPT,
    async (_e, sessionId: unknown, cwd: unknown, text: unknown): Promise<IpcResult> => {
      if (typeof sessionId !== 'string' || typeof cwd !== 'string' || typeof text !== 'string') {
        return { success: false, error: 'Invalid arguments' };
      }
      try {
        await manager.sendPrompt(sessionId, cwd, text);
        return { success: true };
      } catch (error) {
        logger.error('sendPrompt failed', error);
        return fail(error);
      }
    }
  );

  ipcMain.handle(AGENT_INTERRUPT, async (_e, sessionId: unknown): Promise<IpcResult> => {
    if (typeof sessionId !== 'string') return { success: false, error: 'Invalid arguments' };
    await manager.interrupt(sessionId);
    return { success: true };
  });

  ipcMain.handle(AGENT_RESPOND_PERMISSION, (_e, requestId: unknown, allow: unknown): IpcResult => {
    if (typeof requestId !== 'string' || typeof allow !== 'boolean') {
      return { success: false, error: 'Invalid arguments' };
    }
    manager.respondPermission(requestId, allow);
    return { success: true };
  });

  ipcMain.handle(AGENT_GET_STATE, (_e, sessionId: unknown) => {
    if (typeof sessionId !== 'string') return { success: false, error: 'Invalid arguments' };
    return {
      success: true,
      data: {
        status: manager.getStatus(sessionId),
        permissions: manager.getPendingPermissions(sessionId),
      },
    };
  });

  logger.info('Agent handlers registered');
}

export function removeAgentHandlers(ipcMain: IpcMain): void {
  ipcMain.removeHandler(AGENT_SEND_PROMPT);
  ipcMain.removeHandler(AGENT_INTERRUPT);
  ipcMain.removeHandler(AGENT_RESPOND_PERMISSION);
  ipcMain.removeHandler(AGENT_GET_STATE);
  manager.closeAll();
}
