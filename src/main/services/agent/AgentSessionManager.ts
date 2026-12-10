/**
 * AgentSessionManager - Drives Claude Code sessions from the app via the
 * Claude Agent SDK.
 *
 * One long-lived SDK query per session, fed by a streaming input queue so
 * follow-up prompts reuse the same process. Each query resumes an existing
 * session ID, so the CLI keeps appending to the same JSONL file and the
 * existing FileWatcher → chat view pipeline renders the conversation live.
 *
 * - Runs the user's installed `claude` when found (same version as the terminal).
 * - Refuses to drive a session that is running in another process.
 * - Stops a session's process after it has been idle for a while, or when the
 *   app closes the session; the next prompt resumes it transparently.
 * - Routes permission prompts, questions and plan approvals to the renderer
 *   through `canUseTool` (see permissionRequests.ts).
 * - Tracks the permission mode and model the CLI reports. A mode or model the
 *   user picks while no process runs is applied when the next one starts.
 * - Attaches each process as a plugin surface so plugin panes (e.g. /git) can
 *   be drawn in the app (see pluginSurface.ts).
 */

import { getProjectsBasePath } from '@main/utils/pathDecoder';
import { createLogger } from '@shared/utils/logger';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { existsSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

import { toAgentCommands } from './commandCatalog';
import { buildPermissionRequest, toPermissionResult } from './permissionRequests';
import {
  actionRequest,
  attachSurface,
  closePane,
  getSurfaceRequester,
  PANE_ID_RE,
  type PaneRoster,
  readPaneRoster,
  readSurfacePush,
  renderPane,
  showPane,
  type SurfaceRequester,
} from './pluginSurface';
import { readSettingsDefaults, type SettingsDefaults } from './settingsDefaults';

import type * as AgentSdkModule from '@anthropic-ai/claude-agent-sdk';
import type {
  CanUseTool,
  PermissionResult,
  PermissionUpdate,
  Query,
  SDKMessage,
  SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type {
  AgentCommand,
  AgentMcpServer,
  AgentModel,
  AgentPermissionDecision,
  AgentPermissionMode,
  AgentPermissionRequest,
  AgentPromptInput,
  AgentSessionStatus,
  PluginPanesState,
  PluginUiAction,
  PluginUiNode,
} from '@shared/types/api';

const logger = createLogger('Service:AgentSessionManager');

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROBE_CACHE_TTL_MS = 5 * 60 * 1000;

/** How long a first prompt waits for the surface attach (so /git finds it) */
const SURFACE_ATTACH_TIMEOUT_MS = 5000;

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** The API accepts images up to 5 MB (base64-encoded size). */
export const MAX_IMAGE_BASE64_LENGTH = 5 * 1024 * 1024;
const MAX_IMAGES = 20;

/** Modes the app may switch to. bypassPermissions needs a CLI flag, so it is never set from here. */
const SETTABLE_MODES = new Set<AgentPermissionMode>([
  'default',
  'acceptEdits',
  'plan',
  'auto',
  'dontAsk',
]);

export const SIGN_IN_MESSAGE =
  'Claude Code is not signed in. Run claude in a terminal and use /login, then try again.';

/** Sign-in error with the CLI's own reason, e.g. "Invalid API key · Fix external API key". */
export function signInMessage(reason?: string): string {
  const detail = reason?.trim().slice(0, 200);
  return detail
    ? `Claude Code could not sign in (${detail}). Run claude in a terminal and use /login, or check your API key settings.`
    : SIGN_IN_MESSAGE;
}

const AUTH_ERRORS = new Set([
  'authentication_failed',
  'oauth_org_not_allowed',
  'verification_required',
]);
const AUTH_TEXT_RE =
  /not logged in|please run \/login|invalid api key|authentication|unauthori[sz]ed|\b401\b/i;

type UserContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

/**
 * Build the user message content: plain text, or image blocks followed by the
 * text when images are attached. Throws on empty or invalid input.
 */
// Text-only prompts stay a plain string, the same shape the CLI sends.
// eslint-disable-next-line sonarjs/function-return-type -- string or content blocks by design
export function buildUserContent(input: AgentPromptInput): SDKUserMessage['message']['content'] {
  const text = typeof input.text === 'string' ? input.text : '';
  const images = input.images ?? [];
  if (!text.trim() && images.length === 0) throw new Error('Prompt is empty');
  if (images.length === 0) return text;
  if (images.length > MAX_IMAGES) throw new Error(`Attach at most ${MAX_IMAGES} images`);

  const blocks: UserContentBlock[] = [];
  for (const image of images) {
    if (!IMAGE_TYPES.has(image.mediaType))
      throw new Error(`Unsupported image type: ${image.mediaType}`);
    if (
      typeof image.data !== 'string' ||
      !image.data ||
      image.data.length > MAX_IMAGE_BASE64_LENGTH
    ) {
      throw new Error('Image is empty or larger than 5 MB');
    }
    blocks.push({
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
    });
  }
  if (text.trim()) blocks.push({ type: 'text', text });
  // MessageParam content accepts image blocks; the SDK's bundled typings narrow it.
  return blocks as SDKUserMessage['message']['content'];
}

/** Stop a session's CLI process after this long with nothing running or pending. */
export const DEFAULT_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

type AgentSdk = Pick<typeof AgentSdkModule, 'query'>;

/** Minimal view of SessionRegistry the manager needs (injectable for tests). */
export interface RunningElsewhereSource {
  isRunningElsewhere: (sessionId: string) => boolean;
  refresh: () => Promise<void>;
}

export interface AgentSessionManagerDeps {
  loadSdk?: () => Promise<AgentSdk>;
  resolveExecutable?: () => Promise<string | undefined>;
  registry?: RunningElsewhereSource;
  idleTimeoutMs?: number;
  /** Directory check for the session cwd (injectable for tests) */
  isDirectory?: (path: string) => boolean;
  /** Mode and model a new process in cwd would start with (injectable for tests) */
  readDefaults?: (cwd: string) => SettingsDefaults;
  /** Mode the user picked in the app's settings; overrides Claude Code's defaultMode when set */
  appDefaultMode?: () => AgentPermissionMode | undefined;
  /** Whether a session's JSONL file exists yet (injectable for tests) */
  sessionFileExists?: (sessionId: string) => boolean;
}

/** True when <id>.jsonl exists in any project folder under ~/.claude/projects. */
function defaultSessionFileExists(sessionId: string): boolean {
  const base = getProjectsBasePath();
  try {
    return readdirSync(base, { withFileTypes: true }).some(
      (entry) => entry.isDirectory() && existsSync(join(base, entry.name, `${sessionId}.jsonl`))
    );
  } catch {
    // Unreadable projects folder: resuming is the old behavior
    return true;
  }
}

/** Async queue that feeds user messages into a streaming SDK query. */
class InputQueue {
  private items: SDKUserMessage[] = [];
  private waiter: ((msg: SDKUserMessage | null) => void) | null = null;
  private closed = false;

  push(msg: SDKUserMessage): void {
    if (this.closed) return;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(msg);
    } else {
      this.items.push(msg);
    }
  }

  close(): void {
    this.closed = true;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(null);
    }
  }

  async *iterate(): AsyncGenerator<SDKUserMessage> {
    while (true) {
      const next = this.items.shift();
      if (next) {
        yield next;
        continue;
      }
      if (this.closed) return;
      const msg = await new Promise<SDKUserMessage | null>((resolve) => (this.waiter = resolve));
      if (msg === null) return;
      yield msg;
    }
  }
}

interface PendingPermission {
  request: AgentPermissionRequest;
  resolve: (result: PermissionResult) => void;
  input: Record<string, unknown>;
  /** The CLI's "don't ask again" updates; never taken from the renderer */
  suggestions?: PermissionUpdate[];
}

interface Runner {
  sessionId: string;
  cwd: string;
  query: Query;
  input: InputQueue;
  state: AgentSessionStatus['state'];
  error?: string;
  /** Set by interrupt() so the resulting error result is not shown as a failure */
  interrupted: boolean;
  /** The CLI reported a sign-in problem during this turn */
  authError: boolean;
  idleTimer: NodeJS.Timeout | null;
  permissionMode?: AgentPermissionMode;
  model?: string;
  /** Control-request sender for plugin panes; null when attaching is not possible */
  surface: SurfaceRequester | null;
  /** Settles once the surface attach finished or gave up */
  surfaceReady: Promise<void>;
  panes: PaneRoster;
}

/** What the user picked for a session; applied when its next process starts. */
interface SessionPrefs {
  cwd?: string;
  mode?: AgentPermissionMode;
  /** null: the default model */
  model?: string | null;
}

/** Runners are mutable records owned by the manager. */
function patch(runner: Runner, changes: Partial<Runner>): void {
  Object.assign(runner, changes);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface AgentSessionManagerEvents {
  status: [AgentSessionStatus];
  permission: [AgentPermissionRequest];
  permissionResolved: [{ sessionId: string; requestId: string }];
  pluginPanes: [PluginPanesState];
  pluginInvalidate: [{ sessionId: string }];
}

export class AgentSessionManager extends EventEmitter<AgentSessionManagerEvents> {
  private runners = new Map<string, Runner>();
  private pending = new Map<string, PendingPermission>();
  private prefs = new Map<string, SessionPrefs>();
  /** Starts in progress, so concurrent callers share one process */
  private starting = new Map<string, Promise<Runner>>();
  private sdk: AgentSdk | null = null;
  private probeCache = new Map<
    string,
    { at: number; commands: AgentCommand[]; models: AgentModel[] }
  >();
  private readonly deps: Required<Omit<AgentSessionManagerDeps, 'registry'>> & {
    registry: RunningElsewhereSource | null;
  };

  constructor(deps: AgentSessionManagerDeps = {}) {
    super();
    this.deps = {
      // Externalized ESM package (see electron.vite.config.ts); loaded lazily so a
      // missing SDK never breaks app startup.
      loadSdk: deps.loadSdk ?? (() => import('@anthropic-ai/claude-agent-sdk')),
      resolveExecutable: deps.resolveExecutable ?? (() => Promise.resolve(undefined)),
      registry: deps.registry ?? null,
      idleTimeoutMs: deps.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
      isDirectory:
        deps.isDirectory ??
        ((p: string) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false),
      readDefaults: deps.readDefaults ?? ((cwd: string) => readSettingsDefaults(cwd)),
      appDefaultMode: deps.appDefaultMode ?? (() => undefined),
      sessionFileExists: deps.sessionFileExists ?? defaultSessionFileExists,
    };
  }

  /** Remember the session's working directory so status can show its settings defaults. */
  rememberCwd(sessionId: string, cwd: string): void {
    this.updatePrefs(sessionId, { cwd });
  }

  getStatus(sessionId: string): AgentSessionStatus {
    const runner = this.runners.get(sessionId);
    const prefs = this.prefs.get(sessionId);
    let permissionMode = runner?.permissionMode ?? prefs?.mode;
    let model = runner?.model ?? prefs?.model ?? undefined;
    if (!runner && prefs?.cwd && (!permissionMode || prefs.model === undefined)) {
      const defaults = this.safeDefaults(prefs.cwd);
      permissionMode ??= defaults.permissionMode ?? 'default';
      if (prefs.model === undefined) model = defaults.model;
    }
    return {
      sessionId,
      state: runner?.state ?? 'idle',
      error: runner?.error,
      // A session the app is driving is never "elsewhere" from the app's point of view.
      runningElsewhere: !runner && (this.deps.registry?.isRunningElsewhere(sessionId) ?? false),
      ...(permissionMode ? { permissionMode } : {}),
      ...(model ? { model } : {}),
    };
  }

  getPendingPermissions(sessionId: string): AgentPermissionRequest[] {
    return [...this.pending.values()]
      .filter((p) => p.request.sessionId === sessionId)
      .map((p) => p.request);
  }

  /** Sessions with a live CLI process started by the app. */
  getActiveSessionIds(): string[] {
    return [...this.runners.keys()];
  }

  async sendPrompt(sessionId: string, cwd: string, input: AgentPromptInput): Promise<void> {
    if (!SESSION_ID_RE.test(sessionId)) throw new Error('Invalid session ID');
    const content = buildUserContent(input);
    const runner = await this.ensureRunner(sessionId, cwd);
    // A plugin command such as /git needs the surface attached before it runs.
    await runner.surfaceReady;
    patch(runner, { authError: false });
    runner.input.push({
      type: 'user',
      message: { role: 'user', content },
      parent_tool_use_id: null,
      origin: { kind: 'human' },
    });
    this.setState(runner, 'running');
  }

  /**
   * Slash commands for the `/` menu. Asks the session's running CLI when there is
   * one; otherwise starts a short-lived CLI in cwd just to list them (about a
   * second, no session file is created). Probe results are cached per cwd.
   */
  async getCommands(sessionId: string, cwd: string): Promise<AgentCommand[]> {
    const runner = this.runners.get(sessionId);
    if (runner) return toAgentCommands(await runner.query.supportedCommands());
    return (await this.probe(cwd)).commands;
  }

  /** Models for the model picker, from the running CLI or a probe. */
  async getModels(sessionId: string, cwd: string): Promise<AgentModel[]> {
    const runner = this.runners.get(sessionId);
    if (runner) return toAgentModels(await runner.query.supportedModels());
    return (await this.probe(cwd)).models;
  }

  /**
   * Switch the permission mode. With a running process the CLI decides what
   * mode is actually in effect; otherwise the mode is used for the next start.
   */
  async setPermissionMode(
    sessionId: string,
    cwd: string,
    mode: AgentPermissionMode
  ): Promise<AgentPermissionMode> {
    if (!SETTABLE_MODES.has(mode)) throw new Error(`Cannot switch to ${mode} from the app`);
    this.rememberCwd(sessionId, cwd);
    const runner = this.runners.get(sessionId);
    let effective = mode;
    if (runner) {
      const response = await runner.query.setPermissionMode(mode);
      effective = response?.mode ?? mode;
      patch(runner, { permissionMode: effective });
    }
    this.updatePrefs(sessionId, { mode: effective });
    this.emit('status', this.getStatus(sessionId));
    return effective;
  }

  /** Switch model now, or for the next start. null returns to the default model. */
  async setModel(sessionId: string, cwd: string, model: string | null): Promise<void> {
    this.rememberCwd(sessionId, cwd);
    const runner = this.runners.get(sessionId);
    if (runner) {
      await runner.query.setModel(model ?? undefined);
      patch(runner, { model: model ?? undefined });
    }
    this.updatePrefs(sessionId, { model });
    this.emit('status', this.getStatus(sessionId));
  }

  /** MCP servers as the session's CLI sees them. Starts the process when needed. */
  async getMcpServers(sessionId: string, cwd: string): Promise<AgentMcpServer[]> {
    const runner = await this.ensureRunner(sessionId, cwd);
    const servers = await runner.query.mcpServerStatus();
    return servers.map((s) => ({
      name: s.name,
      status: s.status,
      ...(s.error ? { error: s.error } : {}),
      ...(s.scope ? { scope: s.scope } : {}),
      toolCount: s.tools?.length ?? 0,
    }));
  }

  async toggleMcpServer(
    sessionId: string,
    cwd: string,
    name: string,
    enabled: boolean
  ): Promise<void> {
    const runner = await this.ensureRunner(sessionId, cwd);
    await runner.query.toggleMcpServer(name, enabled);
  }

  async reconnectMcpServer(sessionId: string, cwd: string, name: string): Promise<void> {
    const runner = await this.ensureRunner(sessionId, cwd);
    await runner.query.reconnectMcpServer(name);
  }

  /** The plugin panes open in the session's process (none when it is not running). */
  getPluginPanes(sessionId: string): PluginPanesState {
    const runner = this.runners.get(sessionId);
    return {
      sessionId,
      panes: runner?.panes.panes ?? [],
      shownId: runner?.panes.shownId ?? null,
    };
  }

  async renderPluginPane(
    sessionId: string,
    paneId: string,
    columns: number
  ): Promise<PluginUiNode | null> {
    const surface = this.paneSurface(sessionId, paneId);
    if (!surface) return null;
    const title = this.runners.get(sessionId)?.panes.panes.find((p) => p.id === paneId)?.title;
    return renderPane(surface, paneId, columns, title);
  }

  async pluginAction(sessionId: string, paneId: string, action: PluginUiAction): Promise<void> {
    const surface = this.paneSurface(sessionId, paneId);
    if (!surface) throw new Error('This pane is no longer open');
    this.touch(sessionId);
    await surface(actionRequest(paneId, action));
  }

  async showPluginPane(sessionId: string, paneId: string): Promise<void> {
    const surface = this.paneSurface(sessionId, paneId);
    if (surface) await showPane(surface, paneId);
  }

  async closePluginPane(sessionId: string, paneId: string): Promise<void> {
    const surface = this.paneSurface(sessionId, paneId);
    if (surface) await closePane(surface, paneId);
  }

  async interrupt(sessionId: string): Promise<void> {
    const runner = this.runners.get(sessionId);
    if (!runner) return;
    // Only flag a running turn; a stale flag would hide the next run's failure.
    if (runner.state === 'running') patch(runner, { interrupted: true });
    try {
      await runner.query.interrupt();
    } catch (error) {
      logger.warn(`Interrupt failed for ${sessionId}`, error);
    }
  }

  /** Answer a pending request. Throws (and keeps it pending) when the decision does not fit. */
  respondPermission(requestId: string, decision: AgentPermissionDecision): void {
    const pending = this.pending.get(requestId);
    if (!pending) return;
    const result = toPermissionResult(
      pending.request,
      decision,
      pending.input,
      pending.suggestions
    );
    this.pending.delete(requestId);
    pending.resolve(result);
    this.emit('permissionResolved', { sessionId: pending.request.sessionId, requestId });
  }

  /** Stop the session's CLI process. The next prompt resumes it. */
  closeSession(sessionId: string): void {
    const runner = this.runners.get(sessionId);
    if (!runner) return;
    this.runners.delete(sessionId);
    this.clearIdleTimer(runner);
    this.denyPendingFor(sessionId);
    runner.input.close();
    try {
      runner.query.close();
    } catch {
      // already closed
    }
    logger.info(`Closed agent runner for ${sessionId}`);
    this.emit('status', this.getStatus(sessionId));
    this.emitPanes(sessionId);
  }

  closeAll(): void {
    for (const sessionId of [...this.runners.keys()]) this.closeSession(sessionId);
  }

  /** Re-emit status for sessions whose "running elsewhere" state may have changed. */
  notifyRunningElsewhereChanged(sessionIds: Iterable<string>): void {
    for (const sessionId of sessionIds) this.emit('status', this.getStatus(sessionId));
  }

  /** The surface of a running session whose roster holds the pane. */
  private paneSurface(sessionId: string, paneId: string): SurfaceRequester | null {
    if (!PANE_ID_RE.test(paneId)) return null;
    const runner = this.runners.get(sessionId);
    if (!runner?.surface || !runner.panes.panes.some((p) => p.id === paneId)) return null;
    return runner.surface;
  }

  /** Using a pane counts as activity: restart the idle countdown. */
  private touch(sessionId: string): void {
    const runner = this.runners.get(sessionId);
    if (runner?.state === 'idle') this.armIdleTimer(runner);
  }

  private emitPanes(sessionId: string): void {
    this.emit('pluginPanes', this.getPluginPanes(sessionId));
  }

  /** Join the session as a plugin surface; best-effort and bounded in time. */
  private async attachRunnerSurface(runner: Runner): Promise<void> {
    const surface = runner.surface;
    if (!surface) return;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), SURFACE_ATTACH_TIMEOUT_MS);
      timer.unref?.();
    });
    try {
      const attach = (async () => {
        await runner.query.initializationResult();
        await attachSurface(surface);
        return readPaneRoster(surface);
      })();
      const result = await Promise.race([attach, timeout]);
      if (result === 'timeout') {
        logger.warn(`Plugin surface attach timed out for ${runner.sessionId}`);
        // A late attach still works; its roster arrives as a ui_panes push.
        attach.catch(() => undefined);
        return;
      }
      if (this.runners.get(runner.sessionId) !== runner) return;
      patch(runner, { panes: result });
      if (result.panes.length > 0) this.emitPanes(runner.sessionId);
    } catch (error) {
      logger.warn(`Plugin panes unavailable for ${runner.sessionId}: ${errorText(error)}`);
      patch(runner, { surface: null });
    } finally {
      clearTimeout(timer);
    }
  }

  /** The app setting for mode, or undefined when it follows Claude Code's settings. */
  private appMode(): AgentPermissionMode | undefined {
    try {
      const mode = this.deps.appDefaultMode();
      return mode && SETTABLE_MODES.has(mode) ? mode : undefined;
    } catch {
      return undefined;
    }
  }

  private safeDefaults(cwd: string): SettingsDefaults {
    let defaults: SettingsDefaults = {};
    try {
      defaults = this.deps.readDefaults(cwd);
    } catch {
      // unreadable settings: CLI defaults
    }
    const mode = this.appMode();
    return mode ? { ...defaults, permissionMode: mode } : defaults;
  }

  private updatePrefs(sessionId: string, changes: SessionPrefs): void {
    this.prefs.set(sessionId, { ...this.prefs.get(sessionId), ...changes });
  }

  /** The session's running process, or a new one after the same checks sendPrompt makes. */
  private async ensureRunner(sessionId: string, cwd: string): Promise<Runner> {
    if (!SESSION_ID_RE.test(sessionId)) throw new Error('Invalid session ID');
    const existing = this.runners.get(sessionId);
    if (existing) return existing;
    const inFlight = this.starting.get(sessionId);
    if (inFlight) return inFlight;
    const start = this.checkAndStart(sessionId, cwd).finally(() => {
      this.starting.delete(sessionId);
    });
    this.starting.set(sessionId, start);
    return start;
  }

  private async checkAndStart(sessionId: string, cwd: string): Promise<Runner> {
    if (!this.deps.isDirectory(cwd)) {
      throw new Error(`Working directory not found: ${cwd}`);
    }
    await this.deps.registry?.refresh();
    if (this.deps.registry?.isRunningElsewhere(sessionId)) {
      throw new Error(
        'This session is running in another Claude Code process. Close it there to continue here.'
      );
    }
    return this.startRunner(sessionId, cwd);
  }

  /** List commands and models with a short-lived CLI in cwd (cached per cwd). */
  private async probe(cwd: string): Promise<{ commands: AgentCommand[]; models: AgentModel[] }> {
    const cached = this.probeCache.get(cwd);
    if (cached && Date.now() - cached.at < PROBE_CACHE_TTL_MS) return cached;
    if (!this.deps.isDirectory(cwd)) throw new Error(`Working directory not found: ${cwd}`);

    this.sdk ??= await this.deps.loadSdk();
    const executable = await this.deps.resolveExecutable();
    const idle = new InputQueue();
    const probe = this.sdk.query({
      prompt: idle.iterate(),
      options: {
        cwd,
        ...(executable ? { pathToClaudeCodeExecutable: executable } : {}),
        systemPrompt: { type: 'preset', preset: 'claude_code' },
        settingSources: ['user', 'project', 'local'],
      },
    });
    try {
      const [commands, models] = await Promise.all([
        probe.supportedCommands(),
        probe.supportedModels(),
      ]);
      const entry = {
        at: Date.now(),
        commands: toAgentCommands(commands),
        models: toAgentModels(models),
      };
      this.probeCache.set(cwd, entry);
      return entry;
    } finally {
      idle.close();
      try {
        probe.close();
      } catch {
        // already closed
      }
    }
  }

  private async startRunner(sessionId: string, cwd: string): Promise<Runner> {
    this.sdk ??= await this.deps.loadSdk();
    const executable = await this.deps.resolveExecutable();
    const input = new InputQueue();
    this.rememberCwd(sessionId, cwd);
    const prefs = this.prefs.get(sessionId);
    // A mode picked for this session wins, then the app setting, then the CLI's own default.
    const mode = prefs?.mode ?? this.appMode();

    const canUseTool: CanUseTool = (toolName, toolInput, options) =>
      new Promise<PermissionResult>((resolve) => {
        const requestId = randomUUID();
        const request = buildPermissionRequest(
          { requestId, sessionId },
          toolName,
          toolInput,
          options
        );
        this.pending.set(requestId, {
          request,
          resolve,
          input: toolInput,
          suggestions: options.suggestions,
        });
        options.signal.addEventListener('abort', () => {
          if (this.pending.delete(requestId)) {
            resolve({ behavior: 'deny', message: 'Request was cancelled.' });
            this.emit('permissionResolved', { sessionId, requestId });
          }
        });
        this.emit('permission', request);
      });

    const q = this.sdk.query({
      prompt: input.iterate(),
      options: {
        cwd,
        // A session with no file yet is new: start it under this ID instead of resuming.
        ...(this.deps.sessionFileExists(sessionId) ? { resume: sessionId } : { sessionId }),
        ...(executable ? { pathToClaudeCodeExecutable: executable } : {}),
        // Without an explicit mode the CLI starts in the user's permissions.defaultMode.
        ...(mode && SETTABLE_MODES.has(mode) ? { permissionMode: mode } : {}),
        ...(prefs?.model ? { model: prefs.model } : {}),
        // Anything not already allowed is asked through canUseTool.
        canUseTool,
        // Behave like the CLI: Claude Code's own system prompt, plus user/project/local
        // settings (CLAUDE.md, permission rules, MCP servers, hooks).
        systemPrompt: { type: 'preset', preset: 'claude_code' },
        settingSources: ['user', 'project', 'local'],
      },
    });

    const runner: Runner = {
      sessionId,
      cwd,
      query: q,
      input,
      state: 'idle',
      interrupted: false,
      authError: false,
      idleTimer: null,
      permissionMode: mode,
      model: prefs?.model ?? undefined,
      surface: getSurfaceRequester(q),
      surfaceReady: Promise.resolve(),
      panes: { panes: [], shownId: null },
    };
    this.runners.set(sessionId, runner);
    this.armIdleTimer(runner);
    void this.consume(runner);
    patch(runner, { surfaceReady: this.attachRunnerSurface(runner) });
    logger.info(
      `Started agent runner for ${sessionId} in ${cwd} (${executable ?? 'bundled Claude Code'})`
    );
    return runner;
  }

  /** React to SDK messages; the chat view itself renders from the JSONL file. */
  private handleMessage(runner: Runner, msg: SDKMessage): void {
    const push = readSurfacePush(msg);
    if (push?.kind === 'panes') {
      patch(runner, { panes: push.roster });
      this.emitPanes(runner.sessionId);
      return;
    }
    if (push?.kind === 'invalidate') {
      if (push.panes && runner.panes.panes.length > 0) {
        this.emit('pluginInvalidate', { sessionId: runner.sessionId });
      }
      return;
    }
    if (msg.type === 'system' && msg.subtype === 'init') {
      patch(runner, { permissionMode: msg.permissionMode, model: msg.model });
      this.updatePrefs(runner.sessionId, { mode: msg.permissionMode });
      this.emit('status', this.getStatus(runner.sessionId));
      return;
    }
    if (msg.type === 'system' && msg.subtype === 'status' && msg.permissionMode) {
      if (msg.permissionMode !== runner.permissionMode) {
        patch(runner, { permissionMode: msg.permissionMode });
        this.updatePrefs(runner.sessionId, { mode: msg.permissionMode });
        this.emit('status', this.getStatus(runner.sessionId));
      }
      return;
    }
    if (msg.type === 'assistant' && msg.error && AUTH_ERRORS.has(msg.error)) {
      patch(runner, { authError: true });
      return;
    }
    if (msg.type === 'auth_status' && msg.error) {
      patch(runner, { authError: true });
      return;
    }
    if (msg.type === 'result') {
      // API errors end with subtype "success" and is_error set.
      const failed = (msg.subtype !== 'success' || msg.is_error) && !runner.interrupted;
      let error: string | undefined;
      if (failed) {
        const detail =
          msg.subtype === 'success' && typeof msg.result === 'string' ? msg.result : '';
        if (runner.authError || AUTH_TEXT_RE.test(detail)) error = signInMessage(detail);
        else error = detail ? detail.slice(0, 300) : `Run ended: ${msg.subtype}`;
      }
      // The CLI already holds more user turns (e.g. a prompt sent mid-turn); it keeps working.
      const moreQueued = msg.queued_turn_count ?? 0;
      if (!failed && !runner.interrupted && moreQueued > 0) return;
      patch(runner, { interrupted: false, authError: false });
      this.setState(runner, 'idle', error);
    }
  }

  private async consume(runner: Runner): Promise<void> {
    try {
      for await (const msg of runner.query) this.handleMessage(runner, msg);
    } catch (error) {
      logger.error(`Agent runner for ${runner.sessionId} failed`, error);
      if (this.runners.get(runner.sessionId) === runner) {
        const text = errorText(error);
        this.setState(runner, 'error', AUTH_TEXT_RE.test(text) ? signInMessage() : text);
      }
    } finally {
      if (this.runners.get(runner.sessionId) === runner) {
        // Process ended on its own: forget it; the next prompt starts a new one.
        this.runners.delete(runner.sessionId);
        this.clearIdleTimer(runner);
        this.denyPendingFor(runner.sessionId);
        const status = this.getStatus(runner.sessionId);
        this.emit(
          'status',
          runner.state === 'error' ? { ...status, state: 'error', error: runner.error } : status
        );
        this.emitPanes(runner.sessionId);
      }
    }
  }

  private setState(runner: Runner, state: AgentSessionStatus['state'], error?: string): void {
    patch(runner, { state, error });
    if (state === 'idle') this.armIdleTimer(runner);
    else this.clearIdleTimer(runner);
    this.emit('status', this.getStatus(runner.sessionId));
  }

  private armIdleTimer(runner: Runner): void {
    this.clearIdleTimer(runner);
    const timer = setTimeout(() => {
      patch(runner, { idleTimer: null });
      const hasPending = this.getPendingPermissions(runner.sessionId).length > 0;
      if (
        this.runners.get(runner.sessionId) === runner &&
        runner.state !== 'running' &&
        !hasPending
      ) {
        logger.info(`Stopping idle agent runner for ${runner.sessionId}`);
        this.closeSession(runner.sessionId);
      }
    }, this.deps.idleTimeoutMs);
    timer.unref?.();
    patch(runner, { idleTimer: timer });
  }

  private clearIdleTimer(runner: Runner): void {
    if (runner.idleTimer) clearTimeout(runner.idleTimer);
    patch(runner, { idleTimer: null });
  }

  private denyPendingFor(sessionId: string): void {
    for (const [requestId, p] of this.pending) {
      if (p.request.sessionId !== sessionId) continue;
      this.pending.delete(requestId);
      p.resolve({ behavior: 'deny', message: 'Session closed.' });
      this.emit('permissionResolved', { sessionId, requestId });
    }
  }
}

type SdkModelInfo = Awaited<ReturnType<Query['supportedModels']>>[number];

function toAgentModels(models: SdkModelInfo[]): AgentModel[] {
  return models.map((m) => ({
    value: m.value,
    ...(m.resolvedModel ? { resolvedModel: m.resolvedModel } : {}),
    displayName: m.displayName,
    description: m.description,
  }));
}
