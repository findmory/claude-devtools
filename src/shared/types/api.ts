/**
 * IPC API type definitions for Electron preload bridge.
 *
 * These types define the interface exposed to the renderer process
 * via contextBridge. The actual implementation lives in src/preload/index.ts.
 *
 * Shared between preload and renderer processes.
 */

import type { LinksAPI } from './linkProfiles';
import type {
  AppConfig,
  DetectedError,
  NotificationTrigger,
  TriggerTestResult,
} from './notifications';
import type { ThemesAPI } from './themes';
import type { WaterfallData } from './visualization';
import type {
  ConversationGroup,
  FileChangeEvent,
  FindSessionByIdResult,
  FindSessionsByPartialIdResult,
  PaginatedSessionsResult,
  Project,
  RepositoryGroup,
  SearchSessionsResult,
  Session,
  SessionDetailResponse,
  SessionMetrics,
  SessionsByIdsOptions,
  SessionsPaginationOptions,
  SubagentDetail,
} from '@main/types';

// =============================================================================
// Agent Config
// =============================================================================

export interface AgentConfig {
  name: string;
  color?: string;
}

// =============================================================================
// Notifications API
// =============================================================================

/**
 * Result of notifications:get with pagination.
 */
interface NotificationsResult {
  notifications: DetectedError[];
  total: number;
  totalCount: number;
  unreadCount: number;
  hasMore: boolean;
}

/**
 * Notifications API exposed via preload.
 * Note: Event callbacks use `unknown` types because IPC data cannot be typed at the preload layer.
 * Consumers should cast to DetectedError or NotificationClickData as appropriate.
 */
export interface NotificationsAPI {
  get: (options?: { limit?: number; offset?: number }) => Promise<NotificationsResult>;
  markRead: (id: string) => Promise<boolean>;
  markAllRead: () => Promise<boolean>;
  delete: (id: string) => Promise<boolean>;
  clear: () => Promise<boolean>;
  getUnreadCount: () => Promise<number>;
  onNew: (callback: (event: unknown, error: unknown) => void) => () => void;
  onUpdated: (
    callback: (event: unknown, payload: { total: number; unreadCount: number }) => void
  ) => () => void;
  onClicked: (callback: (event: unknown, data: unknown) => void) => () => void;
}

// =============================================================================
// Config API
// =============================================================================

/**
 * Config API exposed via preload.
 */
export interface ConfigAPI {
  get: () => Promise<AppConfig>;
  update: (section: string, data: object) => Promise<AppConfig>;
  addIgnoreRegex: (pattern: string) => Promise<AppConfig>;
  removeIgnoreRegex: (pattern: string) => Promise<AppConfig>;
  addIgnoreRepository: (repositoryId: string) => Promise<AppConfig>;
  removeIgnoreRepository: (repositoryId: string) => Promise<AppConfig>;
  snooze: (minutes: number) => Promise<AppConfig>;
  clearSnooze: () => Promise<AppConfig>;
  // Trigger management methods
  addTrigger: (trigger: Omit<NotificationTrigger, 'isBuiltin'>) => Promise<AppConfig>;
  updateTrigger: (triggerId: string, updates: Partial<NotificationTrigger>) => Promise<AppConfig>;
  removeTrigger: (triggerId: string) => Promise<AppConfig>;
  getTriggers: () => Promise<NotificationTrigger[]>;
  testTrigger: (trigger: NotificationTrigger) => Promise<TriggerTestResult>;
  /** Opens native folder selection dialog and returns selected paths */
  selectFolders: () => Promise<string[]>;
  /** Open native dialog to select local Claude root folder */
  selectClaudeRootFolder: () => Promise<ClaudeRootFolderSelection | null>;
  /** Get resolved Claude root path info for local mode */
  getClaudeRootInfo: () => Promise<ClaudeRootInfo>;
  /** Find Windows WSL Claude root candidates (UNC paths) */
  findWslClaudeRoots: () => Promise<WslClaudeRootCandidate[]>;
  /** Opens the config JSON file in an external editor */
  openInEditor: () => Promise<void>;
  /** Pin a session for a project */
  pinSession: (projectId: string, sessionId: string) => Promise<void>;
  /** Unpin a session for a project */
  unpinSession: (projectId: string, sessionId: string) => Promise<void>;
  /** Hide a session for a project */
  hideSession: (projectId: string, sessionId: string) => Promise<void>;
  /** Unhide a session for a project */
  unhideSession: (projectId: string, sessionId: string) => Promise<void>;
  /** Bulk hide sessions for a project */
  hideSessions: (projectId: string, sessionIds: string[]) => Promise<void>;
  /** Bulk unhide sessions for a project */
  unhideSessions: (projectId: string, sessionIds: string[]) => Promise<void>;
}

export interface ClaudeRootInfo {
  /** Auto-detected default Claude root path for this machine */
  defaultPath: string;
  /** Effective path currently used by local context */
  resolvedPath: string;
  /** Custom override path from settings (null means auto-detect) */
  customPath: string | null;
}

export interface ClaudeRootFolderSelection {
  /** Selected directory absolute path */
  path: string;
  /** Whether the selected folder name is exactly ".claude" */
  isClaudeDirName: boolean;
  /** Whether selected folder contains a "projects" directory */
  hasProjectsDir: boolean;
}

export interface WslClaudeRootCandidate {
  /** WSL distribution name (e.g. Ubuntu) */
  distro: string;
  /** Candidate Claude root path in UNC format */
  path: string;
  /** True if this root contains "projects" directory */
  hasProjectsDir: boolean;
}

// =============================================================================
// Session API
// =============================================================================

/**
 * Session navigation API exposed via preload.
 */
export interface SessionAPI {
  scrollToLine: (sessionId: string, lineNumber: number) => Promise<void>;
}

// =============================================================================
// CLAUDE.md File Info
// =============================================================================

/**
 * CLAUDE.md file information returned from reading operations.
 */
export interface ClaudeMdFileInfo {
  path: string;
  exists: boolean;
  charCount: number;
  estimatedTokens: number;
}

// =============================================================================
// Updater API
// =============================================================================

/**
 * Status payload sent from the main process updater to the renderer.
 */
export interface UpdaterStatus {
  type: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';
  version?: string;
  releaseNotes?: string;
  progress?: { percent: number; transferred: number; total: number };
  error?: string;
}

/**
 * Updater API exposed via preload.
 */
export interface UpdaterAPI {
  check: () => Promise<void>;
  download: () => Promise<void>;
  install: () => Promise<void>;
  onStatus: (callback: (event: unknown, status: unknown) => void) => () => void;
}

// =============================================================================
// Context API
// =============================================================================

/**
 * Context information for listing available contexts.
 */
export interface ContextInfo {
  id: string;
  type: 'local' | 'ssh';
}

// =============================================================================
// SSH API
// =============================================================================

/**
 * SSH connection state.
 */
export type SshConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * SSH authentication method.
 *
 * - `sshConfig`: Defer to the system OpenSSH client's resolution of `~/.ssh/config`
 *   (handles IdentityFile, IdentityAgent, agent socket discovery, default keys).
 * - `password`: Manual password fallback for hosts without keys.
 *
 * Legacy persisted values (`auto`, `agent`, `privateKey`) are normalized to
 * `sshConfig` via {@link normalizeSshAuthMethod} when read from disk.
 */
export type SshAuthMethod = 'sshConfig' | 'password';

/**
 * Coerces persisted SSH auth method values to the current union.
 *
 * The previous union exposed four methods (`auto`, `agent`, `privateKey`, `password`).
 * The first three are now folded into `sshConfig`, which delegates to the user's
 * `~/.ssh/config` exactly the way `ssh <host>` from a terminal would.
 */
export function normalizeSshAuthMethod(raw: unknown): SshAuthMethod {
  return raw === 'password' ? 'password' : 'sshConfig';
}

/**
 * SSH config host entry resolved from ~/.ssh/config.
 */
export interface SshConfigHostEntry {
  alias: string;
  hostName?: string;
  user?: string;
  port?: number;
  identityFiles?: string[];
}

/**
 * SSH connection configuration sent from renderer.
 *
 * Identity files / agent sockets are not part of this payload — `sshConfig`
 * mode resolves them via the system `ssh` binary. The `privateKeyPath` field
 * is retained as an optional legacy carry-over so older persisted profiles
 * still type-check; it is ignored at connect time.
 */
export interface SshConnectionConfig {
  host: string;
  port: number;
  username: string;
  authMethod: SshAuthMethod;
  password?: string;
  /** @deprecated Replaced by IdentityFile resolution via `ssh -G`. Ignored. */
  privateKeyPath?: string;
}

/**
 * Saved SSH connection profile (no password stored).
 */
export interface SshConnectionProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authMethod: SshAuthMethod;
  /** @deprecated Replaced by IdentityFile resolution via `ssh -G`. Ignored. */
  privateKeyPath?: string;
}

/**
 * SSH connection status returned from main process.
 */
export interface SshConnectionStatus {
  state: SshConnectionState;
  host: string | null;
  error: string | null;
  remoteProjectsPath: string | null;
}

/**
 * SSH API exposed via preload.
 */
/**
 * Saved SSH connection config (no password).
 */
export interface SshLastConnection {
  host: string;
  port: number;
  username: string;
  authMethod: SshAuthMethod;
  /** @deprecated Replaced by IdentityFile resolution via `ssh -G`. Ignored. */
  privateKeyPath?: string;
}

export interface SshAPI {
  connect: (config: SshConnectionConfig) => Promise<SshConnectionStatus>;
  disconnect: () => Promise<SshConnectionStatus>;
  getState: () => Promise<SshConnectionStatus>;
  test: (config: SshConnectionConfig) => Promise<{ success: boolean; error?: string }>;
  getConfigHosts: () => Promise<SshConfigHostEntry[]>;
  resolveHost: (alias: string) => Promise<SshConfigHostEntry | null>;
  saveLastConnection: (config: SshLastConnection) => Promise<void>;
  getLastConnection: () => Promise<SshLastConnection | null>;
  onStatus: (callback: (event: unknown, status: SshConnectionStatus) => void) => () => void;
}

// =============================================================================
// HTTP Server API
// =============================================================================

/**
 * HTTP server status returned from main process.
 */
export interface HttpServerStatus {
  running: boolean;
  port: number;
}

/**
 * HTTP Server API for controlling the sidecar server.
 */
export interface HttpServerAPI {
  start: () => Promise<HttpServerStatus>;
  stop: () => Promise<HttpServerStatus>;
  getStatus: () => Promise<HttpServerStatus>;
}

// =============================================================================
// Agent API (POC, Electron local mode only): send prompts to a session
// =============================================================================

/** Image pasted or dropped into the composer (base64, no data: prefix) */
export interface AgentImageAttachment {
  mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  data: string;
}

/** What the composer sends: text (may contain /commands and @mentions) plus images */
export interface AgentPromptInput {
  text: string;
  images?: AgentImageAttachment[];
}

/** A slash command offered in the composer's `/` menu */
export interface AgentCommand {
  name: string;
  description: string;
  argumentHint?: string;
  aliases?: string[];
  /** Claude Code's own command (vs. a skill, custom, plugin or MCP command) */
  builtin: boolean;
  /** Does not work from the app; offered as "Open in Terminal" */
  terminalOnly: boolean;
}

/** A file or folder offered in the composer's `@` menu (path relative to the session cwd) */
export interface AgentFileMatch {
  path: string;
  isDir: boolean;
}

/** Claude Code permission modes (same values as the CLI) */
export type AgentPermissionMode =
  | 'default'
  | 'acceptEdits'
  | 'plan'
  | 'auto'
  | 'dontAsk'
  | 'bypassPermissions';

export interface AgentSessionStatus {
  sessionId: string;
  /** running: a prompt is being processed; idle: waiting for input */
  state: 'idle' | 'running' | 'error';
  error?: string;
  /** The session is open in another Claude Code process (e.g. a terminal); the app must not drive it */
  runningElsewhere?: boolean;
  /** Mode in effect, or the one the next start will use */
  permissionMode?: AgentPermissionMode;
  /** Model in use (a full ID once the CLI reports it, otherwise the chosen alias) */
  model?: string;
}

interface AgentRequestBase {
  requestId: string;
  sessionId: string;
  /** Short sentence for notifications and the card header */
  title: string;
}

/** Claude wants to use a tool that is not already allowed */
export interface AgentToolPermissionRequest extends AgentRequestBase {
  kind: 'tool';
  toolName: string;
  description?: string;
  /** One-line summary of the tool input (command, file path, ...) */
  detail: string;
  /** What "Always allow" saves, or undefined when it is not offered */
  alwaysAllowLabel?: string;
  /** Do not preselect or focus Allow */
  defaultToNo: boolean;
}

export interface AgentQuestionOption {
  label: string;
  description: string;
  preview?: string;
}

export interface AgentQuestion {
  question: string;
  header: string;
  multiSelect: boolean;
  options: AgentQuestionOption[];
}

/** Claude asks multiple-choice questions (AskUserQuestion) */
export interface AgentQuestionRequest extends AgentRequestBase {
  kind: 'question';
  questions: AgentQuestion[];
}

/** Claude finished planning and asks to leave plan mode (ExitPlanMode) */
export interface AgentPlanRequest extends AgentRequestBase {
  kind: 'plan';
  /** Markdown */
  plan: string;
}

export type AgentPermissionRequest =
  | AgentToolPermissionRequest
  | AgentQuestionRequest
  | AgentPlanRequest;

/** The user's answer to an AgentPermissionRequest */
export type AgentPermissionDecision =
  /** Tool: allow, and with `always` also save the CLI's suggested rule */
  | { type: 'allow'; always?: boolean }
  /** Any request: refuse. Without a message Claude stops; with one it continues with the note. */
  | { type: 'deny'; message?: string }
  /** Question: question text → chosen label(s), comma-separated for multi-select */
  | { type: 'answer'; answers: Record<string, string> }
  /** Plan: approve and continue in this mode */
  | { type: 'approvePlan'; mode: 'default' | 'acceptEdits' };

export interface AgentModel {
  /** Value for setModel, e.g. an alias such as "opus" */
  value: string;
  /** Full model ID the value resolves to, when known */
  resolvedModel?: string;
  displayName: string;
  description: string;
}

export interface AgentMcpServer {
  name: string;
  status: 'connected' | 'failed' | 'needs-auth' | 'pending' | 'disabled';
  error?: string;
  scope?: string;
  toolCount: number;
}

// -----------------------------------------------------------------------------
// Plugin panes: panels Claude Code plugins open (e.g. /git), drawn by the app as
// a remote surface. The CLI sends element trees; the app sends clicks and input.
// -----------------------------------------------------------------------------

/** Names the plugin closure behind a Button, Input or Select */
export interface PluginUiPress {
  plugin: string;
  handle: number;
}

/** One element of a plugin's tree (Box, Text, Button, Svg, ...). Strings are text. */
export interface PluginUiNode {
  type: string;
  props?: Record<string, unknown>;
  children?: (PluginUiNode | string)[];
  press?: PluginUiPress;
}

export interface PluginPane {
  id: string;
  title: string;
  plugin: string;
}

/** The panes a session's plugins have open, and which one is shown */
export interface PluginPanesState {
  sessionId: string;
  panes: PluginPane[];
  shownId: string | null;
}

/** A person's action on an element of a pane */
export type PluginUiAction =
  | { type: 'press'; press: PluginUiPress; key?: string }
  | {
      type: 'input';
      press: PluginUiPress;
      key?: string;
      kind: 'change' | 'submit';
      value: string;
    }
  | { type: 'select'; press: PluginUiPress; key?: string; value: string };

/** Embedded shells for the right-hand terminal panel */
export interface TerminalAPI {
  /** Start a login shell in cwd (home if cwd is missing). Returns the terminal id. */
  create: (cwd: string, cols: number, rows: number) => Promise<string>;
  write: (id: string, data: string) => Promise<void>;
  resize: (id: string, cols: number, rows: number) => Promise<void>;
  kill: (id: string) => Promise<void>;
  onData: (callback: (event: { id: string; data: string }) => void) => () => void;
  onExit: (callback: (event: { id: string; exitCode: number }) => void) => () => void;
}

export interface AgentAPI {
  sendPrompt: (sessionId: string, cwd: string, input: AgentPromptInput) => Promise<void>;
  /** Slash commands available in this session's working directory */
  getCommands: (sessionId: string, cwd: string) => Promise<AgentCommand[]>;
  /** Files and folders under cwd matching the query, best first */
  searchFiles: (cwd: string, query: string) => Promise<AgentFileMatch[]>;
  /** Hand the session to `claude --resume` in the user's terminal, optionally running a prompt */
  openInTerminal: (sessionId: string, cwd: string, prompt?: string) => Promise<void>;
  interrupt: (sessionId: string) => Promise<void>;
  respondPermission: (requestId: string, decision: AgentPermissionDecision) => Promise<void>;
  /** Change the mode now, or for the next start when no process is running. Returns the mode in effect. */
  setPermissionMode: (
    sessionId: string,
    cwd: string,
    mode: AgentPermissionMode
  ) => Promise<AgentPermissionMode>;
  getModels: (sessionId: string, cwd: string) => Promise<AgentModel[]>;
  /** Switch model; null returns to the default */
  setModel: (sessionId: string, cwd: string, model: string | null) => Promise<void>;
  /** MCP servers of the session's process (starts it if needed) */
  getMcpServers: (sessionId: string, cwd: string) => Promise<AgentMcpServer[]>;
  toggleMcpServer: (
    sessionId: string,
    cwd: string,
    name: string,
    enabled: boolean
  ) => Promise<void>;
  reconnectMcpServer: (sessionId: string, cwd: string, name: string) => Promise<void>;
  getState: (
    sessionId: string,
    cwd?: string
  ) => Promise<{
    status: AgentSessionStatus;
    permissions: AgentPermissionRequest[];
    pluginPanes: PluginPanesState;
  }>;
  /** The element tree of a plugin pane, or null when it cannot be drawn */
  renderPluginPane: (
    sessionId: string,
    paneId: string,
    columns: number
  ) => Promise<PluginUiNode | null>;
  /** Send a click, typing or a pick to the plugin that drew the element */
  pluginAction: (sessionId: string, paneId: string, action: PluginUiAction) => Promise<void>;
  showPluginPane: (sessionId: string, paneId: string) => Promise<void>;
  closePluginPane: (sessionId: string, paneId: string) => Promise<void>;
  onPluginPanes: (callback: (state: PluginPanesState) => void) => () => void;
  /** A plugin redrew: refetch the session's pane trees */
  onPluginInvalidate: (callback: (data: { sessionId: string }) => void) => () => void;
  onStatus: (callback: (status: AgentSessionStatus) => void) => () => void;
  onPermission: (callback: (request: AgentPermissionRequest) => void) => () => void;
  onPermissionResolved: (
    callback: (data: { sessionId: string; requestId: string }) => void
  ) => () => void;
  /** Stop the session's CLI process (e.g. when its last tab closes) */
  closeSession: (sessionId: string) => Promise<void>;
  /** Show a native notification; clicking it emits onFocusSession */
  notify: (sessionId: string, title: string, body: string) => Promise<void>;
  onFocusSession: (callback: (sessionId: string) => void) => () => void;
}

// =============================================================================
// File Viewer API (files Claude mentions, shown in the right pane)
// =============================================================================

export type FileViewKind = 'markdown' | 'text';

export interface FileViewability {
  viewable: boolean;
  /** Absolute path after ~ expansion and resolving against the project root */
  resolvedPath?: string;
  kind?: FileViewKind;
}

export type FileReadFailure = 'missing' | 'too-large' | 'binary' | 'denied';

export type ReadTextFileResult =
  | { ok: true; content: string; kind: FileViewKind; size: number; mtimeMs: number }
  | { ok: false; reason: FileReadFailure };

/** Sent on file:changed when a watched file changes */
export interface FileChangedEvent {
  /** Watch id returned by watch() */
  id: string;
  path: string;
}

export interface FileViewerAPI {
  checkViewable: (
    paths: string[],
    projectRoot: string | null
  ) => Promise<Record<string, FileViewability>>;
  readText: (filePath: string, projectRoot: string | null) => Promise<ReadTextFileResult>;
  /** Returns a watch id, or null when the file can't be watched */
  watch: (filePath: string, projectRoot: string | null) => Promise<string | null>;
  unwatch: (id: string) => Promise<void>;
  onChanged: (callback: (event: FileChangedEvent) => void) => () => void;
}

// =============================================================================
// Main Electron API
// =============================================================================

/**
 * Complete Electron API exposed to the renderer process via preload script.
 */
export interface ElectronAPI {
  getAppVersion: () => Promise<string>;
  getProjects: () => Promise<Project[]>;
  getSessions: (projectId: string) => Promise<Session[]>;
  getSessionsPaginated: (
    projectId: string,
    cursor: string | null,
    limit?: number,
    options?: SessionsPaginationOptions
  ) => Promise<PaginatedSessionsResult>;
  searchSessions: (
    projectId: string,
    query: string,
    maxResults?: number
  ) => Promise<SearchSessionsResult>;
  searchAllProjects: (query: string, maxResults?: number) => Promise<SearchSessionsResult>;
  findSessionById: (sessionId: string) => Promise<FindSessionByIdResult>;
  findSessionsByPartialId: (fragment: string) => Promise<FindSessionsByPartialIdResult>;
  /**
   * Fetch full session detail.
   *
   * When `knownFingerprint` is provided and matches the current file state,
   * returns a lightweight `{ unchanged: true, fingerprint }` sentinel instead
   * of the full payload. This lets `refreshSessionInPlace` short-circuit
   * no-op refreshes without paying IPC serialization cost.
   *
   * Initial loads (no `knownFingerprint`) always receive a full SessionDetail
   * (or null on error/not-found), preserving backwards-compatible behavior.
   */
  getSessionDetail: (
    projectId: string,
    sessionId: string,
    knownFingerprint?: string
  ) => Promise<SessionDetailResponse | null>;
  getSessionMetrics: (projectId: string, sessionId: string) => Promise<SessionMetrics | null>;
  /** Move a session's files to the system Trash (local sessions only). */
  deleteSession: (
    projectId: string,
    sessionId: string
  ) => Promise<{ success: boolean; error?: string }>;
  getWaterfallData: (projectId: string, sessionId: string) => Promise<WaterfallData | null>;
  getSubagentDetail: (
    projectId: string,
    sessionId: string,
    subagentId: string
  ) => Promise<SubagentDetail | null>;
  getSessionGroups: (projectId: string, sessionId: string) => Promise<ConversationGroup[]>;
  getSessionsByIds: (
    projectId: string,
    sessionIds: string[],
    options?: SessionsByIdsOptions
  ) => Promise<Session[]>;
  /** Rename a session as Claude Code's /rename does (local sessions only). */
  renameSession: (
    projectId: string,
    sessionId: string,
    title: string
  ) => Promise<{ success: true; title: string } | { success: false; error: string }>;

  // Repository grouping (worktree support)
  getRepositoryGroups: () => Promise<RepositoryGroup[]>;
  getWorktreeSessions: (worktreeId: string) => Promise<Session[]>;

  // Validation methods
  validatePath: (
    relativePath: string,
    projectPath: string
  ) => Promise<{ exists: boolean; isDirectory?: boolean }>;
  validateMentions: (
    mentions: { type: 'path'; value: string }[],
    projectPath: string
  ) => Promise<Record<string, boolean>>;

  // CLAUDE.md reading methods
  readClaudeMdFiles: (projectRoot: string) => Promise<Record<string, ClaudeMdFileInfo>>;
  readDirectoryClaudeMd: (dirPath: string) => Promise<ClaudeMdFileInfo>;
  readMentionedFile: (
    absolutePath: string,
    projectRoot: string,
    maxTokens?: number
  ) => Promise<ClaudeMdFileInfo | null>;

  // Agent config reading
  readAgentConfigs: (projectRoot: string) => Promise<Record<string, AgentConfig>>;

  // Notifications API
  notifications: NotificationsAPI;

  // Config API
  config: ConfigAPI;

  // Deep link navigation
  session: SessionAPI;

  // Window zoom sync (for traffic-light-safe layout)
  getZoomFactor: () => Promise<number>;
  onZoomFactorChanged: (callback: (zoomFactor: number) => void) => () => void;

  // File change events (real-time updates)
  onFileChange: (callback: (event: FileChangeEvent) => void) => () => void;
  onTodoChange: (callback: (event: FileChangeEvent) => void) => () => void;

  // Session refresh (Ctrl+R / Cmd+R intercepted by main process)
  onSessionRefresh: (callback: () => void) => () => void;

  // Shell operations
  openPath: (
    targetPath: string,
    projectRoot?: string
  ) => Promise<{ success: boolean; error?: string }>;
  openExternal: (url: string) => Promise<{ success: boolean; error?: string }>;

  // Links: Chrome profile per repository (macOS desktop only)
  links: LinksAPI;

  // Window controls (when title bar is hidden, e.g. Windows / Linux)
  windowControls: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    relaunch: () => Promise<void>;
  };

  // Updater API
  updater: UpdaterAPI;

  // SSH API
  ssh: SshAPI;

  // Context API
  context: {
    list: () => Promise<ContextInfo[]>;
    getActive: () => Promise<string>;
    switch: (contextId: string) => Promise<{ contextId: string }>;
    onChanged: (callback: (event: unknown, data: ContextInfo) => void) => () => void;
  };

  // HTTP Server API
  httpServer: HttpServerAPI;

  // Memory API — per-project Claude memory viewer
  memory: MemoryAPI;
  /** Files Claude mentions, shown in the right pane (Electron only; undefined in browser/HTTP mode) */
  fileViewer?: FileViewerAPI;

  /** Send prompts to sessions (Electron only; undefined in browser/HTTP mode) */
  agent?: AgentAPI;

  /** Embedded terminal (Electron only; undefined in browser/HTTP mode) */
  terminal?: TerminalAPI;

  /** Custom theme files (Electron only; undefined in browser/HTTP mode, which uses built-ins) */
  themes?: ThemesAPI;
}

// =============================================================================
// Memory API types
// =============================================================================

export type OpenTargetId =
  | 'finder'
  | 'cursor'
  | 'vscode'
  | 'zed'
  | 'android-studio'
  | 'xcode'
  | 'ghostty'
  | 'iterm'
  | 'terminal'
  | 'antigravity'
  | 'copy-path';

export interface OpenTarget {
  id: OpenTargetId;
  label: string;
  iconName: string;
  shortcutKey?: string;
  available: boolean;
}

export interface MemoryEntry {
  title: string;
  file: string;
  hook: string;
  lineNumber: number;
}

export interface MemoryIndex {
  rawMarkdown: string;
  entries: MemoryEntry[];
  orphanFiles: string[];
}

export type MemoryReadFileResult =
  | { success: true; content: string; path: string }
  | { success: false; error: string };

export type MemoryOpenResult = { success: true } | { success: false; error: string };

export interface MemoryAPI {
  hasMemory: (projectId: string) => Promise<boolean>;
  getIndex: (projectId: string) => Promise<MemoryIndex | null>;
  readFile: (projectId: string, fileName: string) => Promise<MemoryReadFileResult>;
  listAvailableOpeners: () => Promise<OpenTarget[]>;
  openIn: (
    projectId: string,
    fileName: string | null,
    targetId: OpenTargetId
  ) => Promise<MemoryOpenResult>;
  copyPath: (projectId: string, fileName: string | null) => Promise<MemoryOpenResult>;
  onChanged: (callback: (event: { projectId: string }) => void) => () => void;
}

// =============================================================================
// Window Type Extension
// =============================================================================

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
