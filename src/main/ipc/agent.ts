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
import { ConfigManager } from '../services/infrastructure/ConfigManager';

import type {
  AgentPermissionDecision,
  AgentPermissionMode,
  AgentPromptInput,
  PluginUiAction,
} from '@shared/types/api';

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
const AGENT_SET_PERMISSION_MODE = 'agent:setPermissionMode';
const AGENT_GET_MODELS = 'agent:getModels';
const AGENT_SET_MODEL = 'agent:setModel';
const AGENT_GET_MCP_SERVERS = 'agent:getMcpServers';
const AGENT_TOGGLE_MCP_SERVER = 'agent:toggleMcpServer';
const AGENT_RECONNECT_MCP_SERVER = 'agent:reconnectMcpServer';
const AGENT_NOTIFY = 'agent:notify';
const AGENT_STATUS = 'agent:status';
const AGENT_PERMISSION = 'agent:permission';
const AGENT_PERMISSION_RESOLVED = 'agent:permissionResolved';
const AGENT_FOCUS_SESSION = 'agent:focusSession';
const AGENT_RENDER_PLUGIN_PANE = 'agent:renderPluginPane';
const AGENT_PLUGIN_ACTION = 'agent:pluginAction';
const AGENT_SHOW_PLUGIN_PANE = 'agent:showPluginPane';
const AGENT_CLOSE_PLUGIN_PANE = 'agent:closePluginPane';
const AGENT_PLUGIN_PANES = 'agent:pluginPanes';
const AGENT_PLUGIN_INVALIDATE = 'agent:pluginInvalidate';

const registry = new SessionRegistry();
const manager = new AgentSessionManager({
  resolveExecutable: resolveClaudeExecutable,
  registry,
  // Settings > General > Sessions; 'settings' leaves Claude Code's own defaultMode in charge
  appDefaultMode: () => {
    const mode = ConfigManager.getInstance().getConfig().general.defaultPermissionMode;
    return mode && mode !== 'settings' ? mode : undefined;
  },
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
manager.on('pluginPanes', (state) => broadcast(AGENT_PLUGIN_PANES, state));
manager.on('pluginInvalidate', (data) => broadcast(AGENT_PLUGIN_INVALIDATE, data));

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

const MAX_ANSWERS = 20;

/** Shape check only; the manager checks that the decision fits the request. */
export function isPermissionDecision(value: unknown): value is AgentPermissionDecision {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Record<string, unknown>;
  switch (d.type) {
    case 'allow':
      return d.always === undefined || typeof d.always === 'boolean';
    case 'deny':
      return d.message === undefined || isString(d.message);
    case 'approvePlan':
      return d.mode === 'default' || d.mode === 'acceptEdits';
    case 'answer': {
      if (typeof d.answers !== 'object' || d.answers === null || Array.isArray(d.answers)) {
        return false;
      }
      const entries = Object.entries(d.answers as Record<string, unknown>);
      return entries.length <= MAX_ANSWERS && entries.every(([k, v]) => isString(k) && isString(v));
    }
    default:
      return false;
  }
}

const MAX_PLUGIN_VALUE = 16_384;

function isPluginPress(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return isString(p.plugin, 200) && Number.isInteger(p.handle);
}

/** Shape check for a pane action; the CLI checks the handle against what it drew. */
export function isPluginUiAction(value: unknown): value is PluginUiAction {
  if (typeof value !== 'object' || value === null) return false;
  const a = value as Record<string, unknown>;
  if (!isPluginPress(a.press) || (a.key !== undefined && !isString(a.key, 500))) return false;
  switch (a.type) {
    case 'press':
      return true;
    case 'input':
      return (a.kind === 'change' || a.kind === 'submit') && isString(a.value, MAX_PLUGIN_VALUE);
    case 'select':
      return isString(a.value, MAX_PLUGIN_VALUE);
    default:
      return false;
  }
}

function isColumns(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 10 && (value as number) <= 500;
}

const MODES = new Set(['default', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'bypassPermissions']);

function isMode(value: unknown): value is AgentPermissionMode {
  return typeof value === 'string' && MODES.has(value);
}

/** Run a manager call for (sessionId, cwd, ...) and wrap the result. */
async function guarded<T>(label: string, run: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    return { success: true, data: await run() };
  } catch (error) {
    logger.error(`${label} failed`, error);
    return fail(error);
  }
}

const INVALID: IpcResult<never> = { success: false, error: 'Invalid arguments' };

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

  ipcMain.handle(
    AGENT_RESPOND_PERMISSION,
    (_e, requestId: unknown, decision: unknown): IpcResult => {
      if (!isString(requestId) || !isPermissionDecision(decision)) return INVALID;
      try {
        manager.respondPermission(requestId, decision);
        return { success: true };
      } catch (error) {
        return fail(error);
      }
    }
  );

  ipcMain.handle(
    AGENT_SET_PERMISSION_MODE,
    (_e, sessionId: unknown, cwd: unknown, mode: unknown) => {
      if (!isString(sessionId) || !isString(cwd) || !isMode(mode)) return INVALID;
      return guarded('setPermissionMode', () => manager.setPermissionMode(sessionId, cwd, mode));
    }
  );

  ipcMain.handle(AGENT_GET_MODELS, (_e, sessionId: unknown, cwd: unknown) => {
    if (!isString(sessionId) || !isString(cwd)) return INVALID;
    return guarded('getModels', () => manager.getModels(sessionId, cwd));
  });

  ipcMain.handle(AGENT_SET_MODEL, (_e, sessionId: unknown, cwd: unknown, model: unknown) => {
    if (!isString(sessionId) || !isString(cwd) || (model !== null && !isString(model, 200))) {
      return INVALID;
    }
    return guarded('setModel', () => manager.setModel(sessionId, cwd, model));
  });

  ipcMain.handle(AGENT_GET_MCP_SERVERS, (_e, sessionId: unknown, cwd: unknown) => {
    if (!isString(sessionId) || !isString(cwd)) return INVALID;
    return guarded('getMcpServers', () => manager.getMcpServers(sessionId, cwd));
  });

  ipcMain.handle(
    AGENT_TOGGLE_MCP_SERVER,
    (_e, sessionId: unknown, cwd: unknown, name: unknown, enabled: unknown) => {
      if (
        !isString(sessionId) ||
        !isString(cwd) ||
        !isString(name, 500) ||
        typeof enabled !== 'boolean'
      ) {
        return INVALID;
      }
      return guarded('toggleMcpServer', () =>
        manager.toggleMcpServer(sessionId, cwd, name, enabled)
      );
    }
  );

  ipcMain.handle(
    AGENT_RECONNECT_MCP_SERVER,
    (_e, sessionId: unknown, cwd: unknown, name: unknown) => {
      if (!isString(sessionId) || !isString(cwd) || !isString(name, 500)) return INVALID;
      return guarded('reconnectMcpServer', () => manager.reconnectMcpServer(sessionId, cwd, name));
    }
  );

  ipcMain.handle(AGENT_GET_STATE, async (_e, sessionId: unknown, cwd: unknown) => {
    if (!isString(sessionId) || (cwd !== undefined && !isString(cwd))) return INVALID;
    if (cwd !== undefined) manager.rememberCwd(sessionId, cwd);
    await registry.refresh();
    return {
      success: true,
      data: {
        status: manager.getStatus(sessionId),
        permissions: manager.getPendingPermissions(sessionId),
        pluginPanes: manager.getPluginPanes(sessionId),
      },
    };
  });

  ipcMain.handle(
    AGENT_RENDER_PLUGIN_PANE,
    (_e, sessionId: unknown, paneId: unknown, columns: unknown) => {
      if (!isString(sessionId) || !isString(paneId, 64) || !isColumns(columns)) return INVALID;
      return guarded('renderPluginPane', () =>
        manager.renderPluginPane(sessionId, paneId, columns)
      );
    }
  );

  ipcMain.handle(
    AGENT_PLUGIN_ACTION,
    (_e, sessionId: unknown, paneId: unknown, action: unknown) => {
      if (!isString(sessionId) || !isString(paneId, 64) || !isPluginUiAction(action)) {
        return INVALID;
      }
      return guarded('pluginAction', () => manager.pluginAction(sessionId, paneId, action));
    }
  );

  ipcMain.handle(AGENT_SHOW_PLUGIN_PANE, (_e, sessionId: unknown, paneId: unknown) => {
    if (!isString(sessionId) || !isString(paneId, 64)) return INVALID;
    return guarded('showPluginPane', () => manager.showPluginPane(sessionId, paneId));
  });

  ipcMain.handle(AGENT_CLOSE_PLUGIN_PANE, (_e, sessionId: unknown, paneId: unknown) => {
    if (!isString(sessionId) || !isString(paneId, 64)) return INVALID;
    return guarded('closePluginPane', () => manager.closePluginPane(sessionId, paneId));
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
  ipcMain.removeHandler(AGENT_SET_PERMISSION_MODE);
  ipcMain.removeHandler(AGENT_GET_MODELS);
  ipcMain.removeHandler(AGENT_SET_MODEL);
  ipcMain.removeHandler(AGENT_GET_MCP_SERVERS);
  ipcMain.removeHandler(AGENT_TOGGLE_MCP_SERVER);
  ipcMain.removeHandler(AGENT_RECONNECT_MCP_SERVER);
  ipcMain.removeHandler(AGENT_NOTIFY);
  ipcMain.removeHandler(AGENT_RENDER_PLUGIN_PANE);
  ipcMain.removeHandler(AGENT_PLUGIN_ACTION);
  ipcMain.removeHandler(AGENT_SHOW_PLUGIN_PANE);
  ipcMain.removeHandler(AGENT_CLOSE_PLUGIN_PANE);
  manager.closeAll();
  registry.stop();
}
