import { WINDOW_ZOOM_FACTOR_CHANGED_CHANNEL } from '@shared/constants';
import { contextBridge, ipcRenderer } from 'electron';

import {
  AGENT_CLOSE_PLUGIN_PANE,
  AGENT_CLOSE_SESSION,
  AGENT_FOCUS_SESSION,
  AGENT_GET_COMMANDS,
  AGENT_GET_MCP_SERVERS,
  AGENT_GET_MODELS,
  AGENT_GET_STATE,
  AGENT_INTERRUPT,
  AGENT_NOTIFY,
  AGENT_OPEN_IN_TERMINAL,
  AGENT_PERMISSION,
  AGENT_PERMISSION_RESOLVED,
  AGENT_PLUGIN_ACTION,
  AGENT_PLUGIN_INVALIDATE,
  AGENT_PLUGIN_PANES,
  AGENT_RECONNECT_MCP_SERVER,
  AGENT_RENDER_PLUGIN_PANE,
  AGENT_RESPOND_PERMISSION,
  AGENT_SEARCH_FILES,
  AGENT_SEND_PROMPT,
  AGENT_SET_MODEL,
  AGENT_SET_PERMISSION_MODE,
  AGENT_SHOW_PLUGIN_PANE,
  AGENT_STATUS,
  AGENT_TOGGLE_MCP_SERVER,
  APP_RELAUNCH,
  CONTEXT_CHANGED,
  CONTEXT_GET_ACTIVE,
  CONTEXT_LIST,
  CONTEXT_SWITCH,
  FILE_CHANGED,
  FILE_CHECK_VIEWABLE,
  FILE_READ_TEXT,
  FILE_UNWATCH,
  FILE_WATCH,
  FIND_SESSION_BY_ID,
  FIND_SESSIONS_BY_PARTIAL_ID,
  HTTP_SERVER_GET_STATUS,
  HTTP_SERVER_START,
  HTTP_SERVER_STOP,
  LINKS_GET_STATE,
  LINKS_OPEN,
  LINKS_OPEN_REQUEST,
  LINKS_SET_LAST_PROFILE,
  LINKS_SET_REPO_CHOICE,
  MEMORY_CHANGED,
  MEMORY_COPY_PATH,
  MEMORY_GET_INDEX,
  MEMORY_HAS_MEMORY,
  MEMORY_LIST_OPENERS,
  MEMORY_OPEN_IN,
  MEMORY_READ_FILE,
  SESSION_REFRESH,
  SSH_CONNECT,
  SSH_DISCONNECT,
  SSH_GET_CONFIG_HOSTS,
  SSH_GET_LAST_CONNECTION,
  SSH_GET_STATE,
  SSH_RESOLVE_HOST,
  SSH_SAVE_LAST_CONNECTION,
  SSH_STATUS,
  SSH_TEST,
  TERMINAL_CREATE,
  TERMINAL_DATA,
  TERMINAL_EXIT,
  TERMINAL_KILL,
  TERMINAL_RESIZE,
  TERMINAL_WRITE,
  THEMES_CHANGED,
  THEMES_DELETE,
  THEMES_DUPLICATE,
  THEMES_EXPORT_FILE,
  THEMES_GET,
  THEMES_IMPORT_FILE,
  THEMES_IMPORT_TEXT,
  THEMES_LIST,
  THEMES_RENAME,
  THEMES_REVEAL,
  THEMES_SAVE,
  UPDATER_CHECK,
  UPDATER_DOWNLOAD,
  UPDATER_INSTALL,
  UPDATER_STATUS,
  WINDOW_CLOSE,
  WINDOW_IS_MAXIMIZED,
  WINDOW_MAXIMIZE,
  WINDOW_MINIMIZE,
} from './constants/ipcChannels';
import {
  CONFIG_ADD_IGNORE_REGEX,
  CONFIG_ADD_IGNORE_REPOSITORY,
  CONFIG_ADD_TRIGGER,
  CONFIG_CLEAR_SNOOZE,
  CONFIG_FIND_WSL_CLAUDE_ROOTS,
  CONFIG_GET,
  CONFIG_GET_CLAUDE_ROOT_INFO,
  CONFIG_GET_TRIGGERS,
  CONFIG_HIDE_SESSION,
  CONFIG_HIDE_SESSIONS,
  CONFIG_OPEN_IN_EDITOR,
  CONFIG_PIN_SESSION,
  CONFIG_REMOVE_IGNORE_REGEX,
  CONFIG_REMOVE_IGNORE_REPOSITORY,
  CONFIG_REMOVE_TRIGGER,
  CONFIG_SELECT_CLAUDE_ROOT_FOLDER,
  CONFIG_SELECT_FOLDERS,
  CONFIG_SNOOZE,
  CONFIG_TEST_TRIGGER,
  CONFIG_UNHIDE_SESSION,
  CONFIG_UNHIDE_SESSIONS,
  CONFIG_UNPIN_SESSION,
  CONFIG_UPDATE,
  CONFIG_UPDATE_TRIGGER,
} from './constants/ipcChannels';

import type { ThemeImportResult } from '@shared/theme/importTheme';
import type { ThemeDuplicateMode, ThemeFile, ThemeListEntry } from '@shared/theme/types';
import type {
  AgentCommand,
  AgentFileMatch,
  AgentMcpServer,
  AgentModel,
  AgentPermissionDecision,
  AgentPermissionMode,
  AgentPermissionRequest,
  AgentPromptInput,
  AgentSessionStatus,
  AppConfig,
  ClaudeRootFolderSelection,
  ClaudeRootInfo,
  ContextInfo,
  ElectronAPI,
  FileChangedEvent,
  FileViewability,
  HttpServerStatus,
  LinkProfilesState,
  LinkTarget,
  MemoryIndex,
  MemoryOpenResult,
  MemoryReadFileResult,
  NotificationTrigger,
  OpenTarget,
  OpenTargetId,
  PluginPanesState,
  PluginUiAction,
  PluginUiNode,
  ReadTextFileResult,
  SessionsByIdsOptions,
  SessionsPaginationOptions,
  SshConfigHostEntry,
  SshConnectionConfig,
  SshConnectionStatus,
  SshLastConnection,
  TriggerTestResult,
  WslClaudeRootCandidate,
} from '@shared/types';

// =============================================================================
// IPC Result Types and Helpers
// =============================================================================

/**
 * Standard IPC result structure returned by main process handlers.
 * All config-related IPC calls return this shape.
 */
interface IpcResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

interface IpcFileChangePayload {
  type: 'add' | 'change' | 'unlink';
  path: string;
  projectId?: string;
  sessionId?: string;
  isSubagent: boolean;
}

/**
 * Type-safe IPC invoker for operations that return IpcResult<T>.
 * Throws an Error if the IPC call fails, otherwise returns the typed data.
 */
async function invokeIpcWithResult<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>;
  if (!result.success) {
    throw new Error(result.error ?? 'Unknown error');
  }
  return result.data as T;
}

// Keep latest zoom factor cached even before renderer UI subscribes.
let currentZoomFactor = 1;
ipcRenderer.on(
  WINDOW_ZOOM_FACTOR_CHANGED_CHANNEL,
  (_event: Electron.IpcRendererEvent, zoomFactor: unknown) => {
    if (typeof zoomFactor === 'number' && Number.isFinite(zoomFactor)) {
      currentZoomFactor = zoomFactor;
    }
  }
);

// =============================================================================
// Electron API Implementation
// =============================================================================

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
const electronAPI: ElectronAPI = {
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getProjects: () => ipcRenderer.invoke('get-projects'),
  getSessions: (projectId: string) => ipcRenderer.invoke('get-sessions', projectId),
  getSessionsPaginated: (
    projectId: string,
    cursor: string | null,
    limit?: number,
    options?: SessionsPaginationOptions
  ) => ipcRenderer.invoke('get-sessions-paginated', projectId, cursor, limit, options),
  searchSessions: (projectId: string, query: string, maxResults?: number) =>
    ipcRenderer.invoke('search-sessions', projectId, query, maxResults),
  searchAllProjects: (query: string, maxResults?: number) =>
    ipcRenderer.invoke('search-all-projects', query, maxResults),
  findSessionById: (sessionId: string) => ipcRenderer.invoke(FIND_SESSION_BY_ID, sessionId),
  findSessionsByPartialId: (fragment: string) =>
    ipcRenderer.invoke(FIND_SESSIONS_BY_PARTIAL_ID, fragment),
  getSessionDetail: (projectId: string, sessionId: string, knownFingerprint?: string) =>
    ipcRenderer.invoke('get-session-detail', projectId, sessionId, knownFingerprint),
  getSessionMetrics: (projectId: string, sessionId: string) =>
    ipcRenderer.invoke('get-session-metrics', projectId, sessionId),
  deleteSession: (projectId: string, sessionId: string) =>
    ipcRenderer.invoke('delete-session', projectId, sessionId),
  getWaterfallData: (projectId: string, sessionId: string) =>
    ipcRenderer.invoke('get-waterfall-data', projectId, sessionId),
  getSubagentDetail: (projectId: string, sessionId: string, subagentId: string) =>
    ipcRenderer.invoke('get-subagent-detail', projectId, sessionId, subagentId),
  getSessionGroups: (projectId: string, sessionId: string) =>
    ipcRenderer.invoke('get-session-groups', projectId, sessionId),
  getSessionsByIds: (projectId: string, sessionIds: string[], options?: SessionsByIdsOptions) =>
    ipcRenderer.invoke('get-sessions-by-ids', projectId, sessionIds, options),
  renameSession: (projectId: string, sessionId: string, title: string) =>
    ipcRenderer.invoke('rename-session', projectId, sessionId, title),

  // Repository grouping (worktree support)
  getRepositoryGroups: () => ipcRenderer.invoke('get-repository-groups'),
  getWorktreeSessions: (worktreeId: string) =>
    ipcRenderer.invoke('get-worktree-sessions', worktreeId),

  // Validation methods
  validatePath: (relativePath: string, projectPath: string) =>
    ipcRenderer.invoke('validate-path', relativePath, projectPath),
  validateMentions: (mentions: { type: 'path'; value: string }[], projectPath: string) =>
    ipcRenderer.invoke('validate-mentions', mentions, projectPath),

  // CLAUDE.md reading methods
  readClaudeMdFiles: (projectRoot: string) =>
    ipcRenderer.invoke('read-claude-md-files', projectRoot),
  readDirectoryClaudeMd: (dirPath: string) =>
    ipcRenderer.invoke('read-directory-claude-md', dirPath),
  readMentionedFile: (absolutePath: string, projectRoot: string, maxTokens?: number) =>
    ipcRenderer.invoke('read-mentioned-file', absolutePath, projectRoot, maxTokens),

  // Agent config reading
  readAgentConfigs: (projectRoot: string) => ipcRenderer.invoke('read-agent-configs', projectRoot),

  // Notifications API
  notifications: {
    get: (options?: { limit?: number; offset?: number }) =>
      ipcRenderer.invoke('notifications:get', options),
    markRead: (id: string) => ipcRenderer.invoke('notifications:markRead', id),
    markAllRead: () => ipcRenderer.invoke('notifications:markAllRead'),
    delete: (id: string) => ipcRenderer.invoke('notifications:delete', id),
    clear: () => ipcRenderer.invoke('notifications:clear'),
    getUnreadCount: () => ipcRenderer.invoke('notifications:getUnreadCount'),
    onNew: (callback: (event: unknown, error: unknown) => void): (() => void) => {
      ipcRenderer.on(
        'notification:new',
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          'notification:new',
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
    onUpdated: (
      callback: (event: unknown, payload: { total: number; unreadCount: number }) => void
    ): (() => void) => {
      ipcRenderer.on(
        'notification:updated',
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          'notification:updated',
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
    onClicked: (callback: (event: unknown, data: unknown) => void): (() => void) => {
      ipcRenderer.on(
        'notification:clicked',
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          'notification:clicked',
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
  },

  // Config API - uses typed helper to unwrap { success, data, error } responses
  config: {
    get: async (): Promise<AppConfig> => {
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    update: async (section: string, data: object): Promise<AppConfig> => {
      return invokeIpcWithResult<AppConfig>(CONFIG_UPDATE, section, data);
    },
    addIgnoreRegex: async (pattern: string): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_ADD_IGNORE_REGEX, pattern);
      // Re-fetch config after mutation
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    removeIgnoreRegex: async (pattern: string): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_REMOVE_IGNORE_REGEX, pattern);
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    addIgnoreRepository: async (repositoryId: string): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_ADD_IGNORE_REPOSITORY, repositoryId);
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    removeIgnoreRepository: async (repositoryId: string): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_REMOVE_IGNORE_REPOSITORY, repositoryId);
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    snooze: async (minutes: number): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_SNOOZE, minutes);
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    clearSnooze: async (): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_CLEAR_SNOOZE);
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    addTrigger: async (trigger: Omit<NotificationTrigger, 'isBuiltin'>): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_ADD_TRIGGER, trigger);
      // Return updated config
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    updateTrigger: async (
      triggerId: string,
      updates: Partial<NotificationTrigger>
    ): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_UPDATE_TRIGGER, triggerId, updates);
      // Return updated config
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    removeTrigger: async (triggerId: string): Promise<AppConfig> => {
      await invokeIpcWithResult<void>(CONFIG_REMOVE_TRIGGER, triggerId);
      // Return updated config
      return invokeIpcWithResult<AppConfig>(CONFIG_GET);
    },
    getTriggers: async (): Promise<NotificationTrigger[]> => {
      return invokeIpcWithResult<NotificationTrigger[]>(CONFIG_GET_TRIGGERS);
    },
    testTrigger: async (trigger: NotificationTrigger): Promise<TriggerTestResult> => {
      return invokeIpcWithResult<TriggerTestResult>(CONFIG_TEST_TRIGGER, trigger);
    },
    selectFolders: async (): Promise<string[]> => {
      return invokeIpcWithResult<string[]>(CONFIG_SELECT_FOLDERS);
    },
    selectClaudeRootFolder: async (): Promise<ClaudeRootFolderSelection | null> => {
      return invokeIpcWithResult<ClaudeRootFolderSelection | null>(
        CONFIG_SELECT_CLAUDE_ROOT_FOLDER
      );
    },
    getClaudeRootInfo: async (): Promise<ClaudeRootInfo> => {
      return invokeIpcWithResult<ClaudeRootInfo>(CONFIG_GET_CLAUDE_ROOT_INFO);
    },
    findWslClaudeRoots: async (): Promise<WslClaudeRootCandidate[]> => {
      return invokeIpcWithResult<WslClaudeRootCandidate[]>(CONFIG_FIND_WSL_CLAUDE_ROOTS);
    },
    openInEditor: async (): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_OPEN_IN_EDITOR);
    },
    pinSession: async (projectId: string, sessionId: string): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_PIN_SESSION, projectId, sessionId);
    },
    unpinSession: async (projectId: string, sessionId: string): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_UNPIN_SESSION, projectId, sessionId);
    },
    hideSession: async (projectId: string, sessionId: string): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_HIDE_SESSION, projectId, sessionId);
    },
    unhideSession: async (projectId: string, sessionId: string): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_UNHIDE_SESSION, projectId, sessionId);
    },
    hideSessions: async (projectId: string, sessionIds: string[]): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_HIDE_SESSIONS, projectId, sessionIds);
    },
    unhideSessions: async (projectId: string, sessionIds: string[]): Promise<void> => {
      return invokeIpcWithResult<void>(CONFIG_UNHIDE_SESSIONS, projectId, sessionIds);
    },
  },

  // Deep link navigation
  session: {
    scrollToLine: (sessionId: string, lineNumber: number) =>
      ipcRenderer.invoke('session:scrollToLine', sessionId, lineNumber),
  },

  // Zoom factor sync (used for traffic-light-safe layout)
  getZoomFactor: async (): Promise<number> => currentZoomFactor,
  onZoomFactorChanged: (callback: (zoomFactor: number) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, zoomFactor: unknown): void => {
      if (typeof zoomFactor !== 'number' || !Number.isFinite(zoomFactor)) return;
      currentZoomFactor = zoomFactor;
      callback(zoomFactor);
    };
    ipcRenderer.on(WINDOW_ZOOM_FACTOR_CHANGED_CHANNEL, listener);
    return (): void => {
      ipcRenderer.removeListener(WINDOW_ZOOM_FACTOR_CHANGED_CHANNEL, listener);
    };
  },

  // File change events (real-time updates)
  onFileChange: (callback: (event: IpcFileChangePayload) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: IpcFileChangePayload): void =>
      callback(data);
    ipcRenderer.on('file-change', listener);
    return (): void => {
      ipcRenderer.removeListener('file-change', listener);
    };
  },

  // Session refresh event (Ctrl+R / Cmd+R intercepted by main process)
  onSessionRefresh: (callback: () => void): (() => void) => {
    const listener = (): void => callback();
    ipcRenderer.on(SESSION_REFRESH, listener);
    return (): void => {
      ipcRenderer.removeListener(SESSION_REFRESH, listener);
    };
  },

  // Shell operations
  openPath: (targetPath: string, projectRoot?: string) =>
    ipcRenderer.invoke('shell:openPath', targetPath, projectRoot),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),

  // Links: Chrome profile per repository
  links: {
    getState: () => ipcRenderer.invoke(LINKS_GET_STATE) as Promise<LinkProfilesState>,
    open: (url: string, target: LinkTarget) => ipcRenderer.invoke(LINKS_OPEN, url, target),
    setRepoChoice: (repositoryId: string, target: LinkTarget | null) =>
      ipcRenderer.invoke(LINKS_SET_REPO_CHOICE, repositoryId, target) as Promise<LinkProfilesState>,
    setLastProfile: (profileDir: string) =>
      ipcRenderer.invoke(LINKS_SET_LAST_PROFILE, profileDir) as Promise<void>,
    onOpenRequest: (callback: (url: string) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, url: unknown): void => {
        if (typeof url === 'string') callback(url);
      };
      ipcRenderer.on(LINKS_OPEN_REQUEST, listener);
      return (): void => {
        ipcRenderer.removeListener(LINKS_OPEN_REQUEST, listener);
      };
    },
  },

  // Themes: custom theme files in ~/.claude/claude-devtools-themes/
  themes: {
    list: () => ipcRenderer.invoke(THEMES_LIST) as Promise<ThemeListEntry[]>,
    get: (id: string) => ipcRenderer.invoke(THEMES_GET, id) as Promise<ThemeFile | null>,
    save: (theme: ThemeFile) => invokeIpcWithResult<ThemeFile>(THEMES_SAVE, theme),
    delete: async (id: string): Promise<void> => {
      await invokeIpcWithResult<null>(THEMES_DELETE, id);
    },
    rename: (id: string, name: string) => invokeIpcWithResult<ThemeFile>(THEMES_RENAME, id, name),
    duplicate: (id: string, name: string, mode: ThemeDuplicateMode) =>
      invokeIpcWithResult<ThemeFile>(THEMES_DUPLICATE, id, name, mode),
    importFromText: (text: string) =>
      ipcRenderer.invoke(THEMES_IMPORT_TEXT, text) as Promise<ThemeImportResult>,
    importFromFile: () =>
      ipcRenderer.invoke(THEMES_IMPORT_FILE) as Promise<ThemeImportResult | null>,
    exportToFile: (id: string) => invokeIpcWithResult<string | null>(THEMES_EXPORT_FILE, id),
    reveal: async (stem: string): Promise<void> => {
      await invokeIpcWithResult<null>(THEMES_REVEAL, stem);
    },
    onChange: (callback: () => void): (() => void) => {
      const listener = (): void => callback();
      ipcRenderer.on(THEMES_CHANGED, listener);
      return (): void => {
        ipcRenderer.removeListener(THEMES_CHANGED, listener);
      };
    },
  },

  // Window controls (when title bar is hidden, e.g. Windows / Linux)
  windowControls: {
    minimize: () => ipcRenderer.invoke(WINDOW_MINIMIZE),
    maximize: () => ipcRenderer.invoke(WINDOW_MAXIMIZE),
    close: () => ipcRenderer.invoke(WINDOW_CLOSE),
    isMaximized: () => ipcRenderer.invoke(WINDOW_IS_MAXIMIZED) as Promise<boolean>,
    relaunch: () => ipcRenderer.invoke(APP_RELAUNCH),
  },

  onTodoChange: (callback: (event: IpcFileChangePayload) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: IpcFileChangePayload): void =>
      callback(data);
    ipcRenderer.on('todo-change', listener);
    return (): void => {
      ipcRenderer.removeListener('todo-change', listener);
    };
  },

  // Updater API
  updater: {
    check: () => ipcRenderer.invoke(UPDATER_CHECK),
    download: () => ipcRenderer.invoke(UPDATER_DOWNLOAD),
    install: () => ipcRenderer.invoke(UPDATER_INSTALL),
    onStatus: (callback: (event: unknown, status: unknown) => void): (() => void) => {
      ipcRenderer.on(
        UPDATER_STATUS,
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          UPDATER_STATUS,
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
  },

  // SSH API
  ssh: {
    connect: async (config: SshConnectionConfig): Promise<SshConnectionStatus> => {
      return invokeIpcWithResult<SshConnectionStatus>(SSH_CONNECT, config);
    },
    disconnect: async (): Promise<SshConnectionStatus> => {
      return invokeIpcWithResult<SshConnectionStatus>(SSH_DISCONNECT);
    },
    getState: async (): Promise<SshConnectionStatus> => {
      return invokeIpcWithResult<SshConnectionStatus>(SSH_GET_STATE);
    },
    test: async (config: SshConnectionConfig): Promise<{ success: boolean; error?: string }> => {
      return invokeIpcWithResult<{ success: boolean; error?: string }>(SSH_TEST, config);
    },
    getConfigHosts: async (): Promise<SshConfigHostEntry[]> => {
      return invokeIpcWithResult<SshConfigHostEntry[]>(SSH_GET_CONFIG_HOSTS);
    },
    resolveHost: async (alias: string): Promise<SshConfigHostEntry | null> => {
      return invokeIpcWithResult<SshConfigHostEntry | null>(SSH_RESOLVE_HOST, alias);
    },
    saveLastConnection: async (config: SshLastConnection): Promise<void> => {
      return invokeIpcWithResult<void>(SSH_SAVE_LAST_CONNECTION, config);
    },
    getLastConnection: async (): Promise<SshLastConnection | null> => {
      return invokeIpcWithResult<SshLastConnection | null>(SSH_GET_LAST_CONNECTION);
    },
    onStatus: (callback: (event: unknown, status: SshConnectionStatus) => void): (() => void) => {
      ipcRenderer.on(
        SSH_STATUS,
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          SSH_STATUS,
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
  },

  // Context API
  context: {
    list: async (): Promise<ContextInfo[]> => {
      return invokeIpcWithResult<ContextInfo[]>(CONTEXT_LIST);
    },
    getActive: async (): Promise<string> => {
      return invokeIpcWithResult<string>(CONTEXT_GET_ACTIVE);
    },
    switch: async (contextId: string): Promise<{ contextId: string }> => {
      return invokeIpcWithResult<{ contextId: string }>(CONTEXT_SWITCH, contextId);
    },
    onChanged: (callback: (event: unknown, data: ContextInfo) => void): (() => void) => {
      ipcRenderer.on(
        CONTEXT_CHANGED,
        callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
      );
      return (): void => {
        ipcRenderer.removeListener(
          CONTEXT_CHANGED,
          callback as (event: Electron.IpcRendererEvent, ...args: unknown[]) => void
        );
      };
    },
  },

  // HTTP Server API
  httpServer: {
    start: async (): Promise<HttpServerStatus> => {
      return invokeIpcWithResult<HttpServerStatus>(HTTP_SERVER_START);
    },
    stop: async (): Promise<HttpServerStatus> => {
      return invokeIpcWithResult<HttpServerStatus>(HTTP_SERVER_STOP);
    },
    getStatus: async (): Promise<HttpServerStatus> => {
      return invokeIpcWithResult<HttpServerStatus>(HTTP_SERVER_GET_STATUS);
    },
  },

  // Memory API
  memory: {
    hasMemory: (projectId: string): Promise<boolean> =>
      ipcRenderer.invoke(MEMORY_HAS_MEMORY, projectId) as Promise<boolean>,
    getIndex: (projectId: string): Promise<MemoryIndex | null> =>
      ipcRenderer.invoke(MEMORY_GET_INDEX, projectId) as Promise<MemoryIndex | null>,
    readFile: (projectId: string, fileName: string): Promise<MemoryReadFileResult> =>
      ipcRenderer.invoke(MEMORY_READ_FILE, projectId, fileName) as Promise<MemoryReadFileResult>,
    listAvailableOpeners: (): Promise<OpenTarget[]> =>
      ipcRenderer.invoke(MEMORY_LIST_OPENERS) as Promise<OpenTarget[]>,
    openIn: (
      projectId: string,
      fileName: string | null,
      targetId: OpenTargetId
    ): Promise<MemoryOpenResult> =>
      ipcRenderer.invoke(
        MEMORY_OPEN_IN,
        projectId,
        fileName,
        targetId
      ) as Promise<MemoryOpenResult>,
    copyPath: (projectId: string, fileName: string | null): Promise<MemoryOpenResult> =>
      ipcRenderer.invoke(MEMORY_COPY_PATH, projectId, fileName) as Promise<MemoryOpenResult>,
    onChanged: (callback: (event: { projectId: string }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { projectId: string }): void =>
        callback(data);
      ipcRenderer.on(MEMORY_CHANGED, listener);
      return (): void => {
        ipcRenderer.removeListener(MEMORY_CHANGED, listener);
      };
    },
  },

  // File viewer: files Claude mentions, shown in the right pane
  fileViewer: {
    checkViewable: (
      paths: string[],
      projectRoot: string | null
    ): Promise<Record<string, FileViewability>> =>
      ipcRenderer.invoke(FILE_CHECK_VIEWABLE, paths, projectRoot) as Promise<
        Record<string, FileViewability>
      >,
    readText: (filePath: string, projectRoot: string | null): Promise<ReadTextFileResult> =>
      ipcRenderer.invoke(FILE_READ_TEXT, filePath, projectRoot) as Promise<ReadTextFileResult>,
    watch: (filePath: string, projectRoot: string | null): Promise<string | null> =>
      ipcRenderer.invoke(FILE_WATCH, filePath, projectRoot) as Promise<string | null>,
    unwatch: (id: string): Promise<void> => ipcRenderer.invoke(FILE_UNWATCH, id) as Promise<void>,
    onChanged: (callback: (event: FileChangedEvent) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: FileChangedEvent): void =>
        callback(data);
      ipcRenderer.on(FILE_CHANGED, listener);
      return (): void => {
        ipcRenderer.removeListener(FILE_CHANGED, listener);
      };
    },
  },

  // Terminal API: embedded shells for the right-hand panel
  terminal: {
    create: (cwd: string, cols: number, rows: number): Promise<string> =>
      invokeIpcWithResult<string>(TERMINAL_CREATE, cwd, cols, rows),
    write: async (id: string, data: string): Promise<void> => {
      await invokeIpcWithResult<void>(TERMINAL_WRITE, id, data);
    },
    resize: async (id: string, cols: number, rows: number): Promise<void> => {
      await invokeIpcWithResult<void>(TERMINAL_RESIZE, id, cols, rows);
    },
    kill: async (id: string): Promise<void> => {
      await invokeIpcWithResult<void>(TERMINAL_KILL, id);
    },
    onData: (callback: (event: { id: string; data: string }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { id: string; data: string }): void =>
        callback(data);
      ipcRenderer.on(TERMINAL_DATA, listener);
      return (): void => {
        ipcRenderer.removeListener(TERMINAL_DATA, listener);
      };
    },
    onExit: (callback: (event: { id: string; exitCode: number }) => void): (() => void) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        data: { id: string; exitCode: number }
      ): void => callback(data);
      ipcRenderer.on(TERMINAL_EXIT, listener);
      return (): void => {
        ipcRenderer.removeListener(TERMINAL_EXIT, listener);
      };
    },
  },

  // Agent API (POC): send prompts to a session via the Claude Agent SDK
  agent: {
    sendPrompt: async (sessionId: string, cwd: string, input: AgentPromptInput): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_SEND_PROMPT, sessionId, cwd, input);
    },
    getCommands: (sessionId: string, cwd: string): Promise<AgentCommand[]> =>
      invokeIpcWithResult<AgentCommand[]>(AGENT_GET_COMMANDS, sessionId, cwd),
    searchFiles: (cwd: string, query: string): Promise<AgentFileMatch[]> =>
      invokeIpcWithResult<AgentFileMatch[]>(AGENT_SEARCH_FILES, cwd, query),
    openInTerminal: async (sessionId: string, cwd: string, prompt?: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_OPEN_IN_TERMINAL, sessionId, cwd, prompt);
    },
    interrupt: async (sessionId: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_INTERRUPT, sessionId);
    },
    respondPermission: async (
      requestId: string,
      decision: AgentPermissionDecision
    ): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_RESPOND_PERMISSION, requestId, decision);
    },
    setPermissionMode: (
      sessionId: string,
      cwd: string,
      mode: AgentPermissionMode
    ): Promise<AgentPermissionMode> =>
      invokeIpcWithResult<AgentPermissionMode>(AGENT_SET_PERMISSION_MODE, sessionId, cwd, mode),
    getModels: (sessionId: string, cwd: string): Promise<AgentModel[]> =>
      invokeIpcWithResult<AgentModel[]>(AGENT_GET_MODELS, sessionId, cwd),
    setModel: async (sessionId: string, cwd: string, model: string | null): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_SET_MODEL, sessionId, cwd, model);
    },
    getMcpServers: (sessionId: string, cwd: string): Promise<AgentMcpServer[]> =>
      invokeIpcWithResult<AgentMcpServer[]>(AGENT_GET_MCP_SERVERS, sessionId, cwd),
    toggleMcpServer: async (
      sessionId: string,
      cwd: string,
      name: string,
      enabled: boolean
    ): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_TOGGLE_MCP_SERVER, sessionId, cwd, name, enabled);
    },
    reconnectMcpServer: async (sessionId: string, cwd: string, name: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_RECONNECT_MCP_SERVER, sessionId, cwd, name);
    },
    getState: async (sessionId: string, cwd?: string) =>
      invokeIpcWithResult<{
        status: AgentSessionStatus;
        permissions: AgentPermissionRequest[];
        pluginPanes: PluginPanesState;
      }>(AGENT_GET_STATE, sessionId, cwd),
    renderPluginPane: (
      sessionId: string,
      paneId: string,
      columns: number
    ): Promise<PluginUiNode | null> =>
      invokeIpcWithResult<PluginUiNode | null>(
        AGENT_RENDER_PLUGIN_PANE,
        sessionId,
        paneId,
        columns
      ),
    pluginAction: async (
      sessionId: string,
      paneId: string,
      action: PluginUiAction
    ): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_PLUGIN_ACTION, sessionId, paneId, action);
    },
    showPluginPane: async (sessionId: string, paneId: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_SHOW_PLUGIN_PANE, sessionId, paneId);
    },
    closePluginPane: async (sessionId: string, paneId: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_CLOSE_PLUGIN_PANE, sessionId, paneId);
    },
    onPluginPanes: (callback: (state: PluginPanesState) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, state: PluginPanesState): void =>
        callback(state);
      ipcRenderer.on(AGENT_PLUGIN_PANES, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_PLUGIN_PANES, listener);
      };
    },
    onPluginInvalidate: (callback: (data: { sessionId: string }) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, data: { sessionId: string }): void =>
        callback(data);
      ipcRenderer.on(AGENT_PLUGIN_INVALIDATE, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_PLUGIN_INVALIDATE, listener);
      };
    },
    onStatus: (callback: (status: AgentSessionStatus) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, status: AgentSessionStatus): void =>
        callback(status);
      ipcRenderer.on(AGENT_STATUS, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_STATUS, listener);
      };
    },
    onPermission: (callback: (request: AgentPermissionRequest) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, request: AgentPermissionRequest): void =>
        callback(request);
      ipcRenderer.on(AGENT_PERMISSION, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_PERMISSION, listener);
      };
    },
    onPermissionResolved: (
      callback: (data: { sessionId: string; requestId: string }) => void
    ): (() => void) => {
      const listener = (
        _e: Electron.IpcRendererEvent,
        data: { sessionId: string; requestId: string }
      ): void => callback(data);
      ipcRenderer.on(AGENT_PERMISSION_RESOLVED, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_PERMISSION_RESOLVED, listener);
      };
    },
    closeSession: async (sessionId: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_CLOSE_SESSION, sessionId);
    },
    notify: async (sessionId: string, title: string, body: string): Promise<void> => {
      await invokeIpcWithResult<void>(AGENT_NOTIFY, sessionId, title, body);
    },
    onFocusSession: (callback: (sessionId: string) => void): (() => void) => {
      const listener = (_e: Electron.IpcRendererEvent, sessionId: string): void =>
        callback(sessionId);
      ipcRenderer.on(AGENT_FOCUS_SESSION, listener);
      return (): void => {
        ipcRenderer.removeListener(AGENT_FOCUS_SESSION, listener);
      };
    },
  },
};

// Use contextBridge to securely expose the API to the renderer process
contextBridge.exposeInMainWorld('electronAPI', electronAPI);
