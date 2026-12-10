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
 * - Routes permission prompts to the renderer through `canUseTool`.
 */

import { createLogger } from '@shared/utils/logger';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { statSync } from 'fs';

import { toAgentCommands } from './commandCatalog';

import type * as AgentSdkModule from '@anthropic-ai/claude-agent-sdk';
import type {
  CanUseTool,
  PermissionResult,
  Query,
  SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type {
  AgentCommand,
  AgentPermissionRequest,
  AgentPromptInput,
  AgentSessionStatus,
} from '@shared/types/api';

const logger = createLogger('Service:AgentSessionManager');

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COMMAND_CACHE_TTL_MS = 5 * 60 * 1000;

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** The API accepts images up to 5 MB (base64-encoded size). */
export const MAX_IMAGE_BASE64_LENGTH = 5 * 1024 * 1024;
const MAX_IMAGES = 20;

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
  idleTimer: NodeJS.Timeout | null;
}

/** Runners are mutable records owned by the manager. */
function patch(runner: Runner, changes: Partial<Runner>): void {
  Object.assign(runner, changes);
}

export interface AgentSessionManagerEvents {
  status: [AgentSessionStatus];
  permission: [AgentPermissionRequest];
  permissionResolved: [{ sessionId: string; requestId: string }];
}

export class AgentSessionManager extends EventEmitter<AgentSessionManagerEvents> {
  private runners = new Map<string, Runner>();
  private pending = new Map<string, PendingPermission>();
  private sdk: AgentSdk | null = null;
  private commandCache = new Map<string, { at: number; commands: AgentCommand[] }>();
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
    };
  }

  getStatus(sessionId: string): AgentSessionStatus {
    const runner = this.runners.get(sessionId);
    return {
      sessionId,
      state: runner?.state ?? 'idle',
      error: runner?.error,
      // A session the app is driving is never "elsewhere" from the app's point of view.
      runningElsewhere: !runner && (this.deps.registry?.isRunningElsewhere(sessionId) ?? false),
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

    let runner = this.runners.get(sessionId);
    if (!runner) {
      if (!this.deps.isDirectory(cwd)) {
        throw new Error(`Working directory not found: ${cwd}`);
      }
      await this.deps.registry?.refresh();
      if (this.deps.registry?.isRunningElsewhere(sessionId)) {
        throw new Error(
          'This session is running in another Claude Code process. Close it there to continue here.'
        );
      }
      runner = await this.startRunner(sessionId, cwd);
    }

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

    const cached = this.commandCache.get(cwd);
    if (cached && Date.now() - cached.at < COMMAND_CACHE_TTL_MS) return cached.commands;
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
      const commands = toAgentCommands(await probe.supportedCommands());
      this.commandCache.set(cwd, { at: Date.now(), commands });
      return commands;
    } finally {
      idle.close();
      try {
        probe.close();
      } catch {
        // already closed
      }
    }
  }

  async interrupt(sessionId: string): Promise<void> {
    const runner = this.runners.get(sessionId);
    if (!runner) return;
    patch(runner, { interrupted: true });
    try {
      await runner.query.interrupt();
    } catch (error) {
      logger.warn(`Interrupt failed for ${sessionId}`, error);
    }
  }

  respondPermission(requestId: string, allow: boolean): void {
    const pending = this.pending.get(requestId);
    if (!pending) return;
    this.pending.delete(requestId);
    pending.resolve(
      allow
        ? { behavior: 'allow', updatedInput: pending.input }
        : { behavior: 'deny', message: 'The user denied this action.' }
    );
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
  }

  closeAll(): void {
    for (const sessionId of [...this.runners.keys()]) this.closeSession(sessionId);
  }

  /** Re-emit status for sessions whose "running elsewhere" state may have changed. */
  notifyRunningElsewhereChanged(sessionIds: Iterable<string>): void {
    for (const sessionId of sessionIds) this.emit('status', this.getStatus(sessionId));
  }

  private async startRunner(sessionId: string, cwd: string): Promise<Runner> {
    this.sdk ??= await this.deps.loadSdk();
    const executable = await this.deps.resolveExecutable();
    const input = new InputQueue();

    const canUseTool: CanUseTool = (toolName, toolInput, options) =>
      new Promise<PermissionResult>((resolve) => {
        const requestId = randomUUID();
        const request: AgentPermissionRequest = {
          requestId,
          sessionId,
          toolName,
          title: options.title ?? `Claude wants to use ${toolName}`,
          description: options.description,
          detail: summarizeToolInput(toolInput),
        };
        this.pending.set(requestId, { request, resolve, input: toolInput });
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
        resume: sessionId,
        ...(executable ? { pathToClaudeCodeExecutable: executable } : {}),
        // Ask the app (canUseTool) for anything that is not already allowed,
        // instead of the headless default that may auto-approve or auto-deny.
        permissionMode: 'default',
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
      idleTimer: null,
    };
    this.runners.set(sessionId, runner);
    void this.consume(runner);
    logger.info(
      `Started agent runner for ${sessionId} in ${cwd} (${executable ?? 'bundled Claude Code'})`
    );
    return runner;
  }

  /** Drain SDK messages; the chat view itself renders from the JSONL file. */
  private async consume(runner: Runner): Promise<void> {
    try {
      for await (const msg of runner.query) {
        if (msg.type === 'result') {
          const failed = msg.subtype !== 'success' && !runner.interrupted;
          patch(runner, { interrupted: false });
          this.setState(runner, 'idle', failed ? `Run ended: ${msg.subtype}` : undefined);
        }
      }
    } catch (error) {
      logger.error(`Agent runner for ${runner.sessionId} failed`, error);
      if (this.runners.get(runner.sessionId) === runner) {
        this.setState(runner, 'error', error instanceof Error ? error.message : String(error));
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

/** One-line, human-readable summary of what a tool call will do. */
export function summarizeToolInput(input: Record<string, unknown>): string {
  const str = (key: string): string | undefined =>
    typeof input[key] === 'string' ? input[key] : undefined;
  const value = str('command') ?? str('file_path') ?? str('path') ?? str('url') ?? str('pattern');
  if (value) return value.length > 400 ? `${value.slice(0, 400)}…` : value;
  const json = JSON.stringify(input);
  return json.length > 400 ? `${json.slice(0, 400)}…` : json;
}
