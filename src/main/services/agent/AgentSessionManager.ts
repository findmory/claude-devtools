/**
 * AgentSessionManager - Drives Claude Code sessions from the app via the
 * Claude Agent SDK (POC).
 *
 * One long-lived SDK query per session, fed by a streaming input queue so
 * follow-up prompts reuse the same process. Each query resumes an existing
 * session ID, so the CLI keeps appending to the same JSONL file and the
 * existing FileWatcher → chat view pipeline renders the conversation live.
 *
 * Permission prompts are routed to the renderer through `canUseTool`.
 */

import { createLogger } from '@shared/utils/logger';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { statSync } from 'fs';

import type * as AgentSdkModule from '@anthropic-ai/claude-agent-sdk';
import type {
  CanUseTool,
  PermissionResult,
  Query,
  SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';
import type { AgentPermissionRequest, AgentSessionStatus } from '@shared/types/api';

const logger = createLogger('Service:AgentSessionManager');

const SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AgentSdk = typeof AgentSdkModule;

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
  status: AgentSessionStatus;
  /** Set by interrupt() so the resulting error result is not shown as a failure */
  interrupted: boolean;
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

  private async loadSdk(): Promise<AgentSdk> {
    // Externalized ESM package (see electron.vite.config.ts); loaded lazily so a
    // missing SDK never breaks app startup.
    this.sdk ??= await import('@anthropic-ai/claude-agent-sdk');
    return this.sdk;
  }

  getStatus(sessionId: string): AgentSessionStatus {
    return this.runners.get(sessionId)?.status ?? { sessionId, state: 'idle' };
  }

  getPendingPermissions(sessionId: string): AgentPermissionRequest[] {
    return [...this.pending.values()]
      .filter((p) => p.request.sessionId === sessionId)
      .map((p) => p.request);
  }

  async sendPrompt(sessionId: string, cwd: string, text: string): Promise<void> {
    if (!SESSION_ID_RE.test(sessionId)) throw new Error('Invalid session ID');
    if (!text.trim()) throw new Error('Prompt is empty');

    let runner = this.runners.get(sessionId);
    if (!runner) {
      if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`Working directory not found: ${cwd}`);
      }
      runner = await this.startRunner(sessionId, cwd);
    }

    runner.input.push({
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null,
      origin: { kind: 'human' },
    });
    this.setStatus(runner, { sessionId, state: 'running' });
  }

  async interrupt(sessionId: string): Promise<void> {
    const runner = this.runners.get(sessionId);
    if (!runner) return;
    Object.assign(runner, { interrupted: true });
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

  closeSession(sessionId: string): void {
    const runner = this.runners.get(sessionId);
    if (!runner) return;
    this.runners.delete(sessionId);
    this.denyPendingFor(sessionId);
    runner.input.close();
    try {
      runner.query.close();
    } catch {
      // already closed
    }
    this.emit('status', { sessionId, state: 'idle' });
  }

  closeAll(): void {
    for (const sessionId of [...this.runners.keys()]) this.closeSession(sessionId);
  }

  private async startRunner(sessionId: string, cwd: string): Promise<Runner> {
    const { query } = await this.loadSdk();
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
          detail: summarizeToolInput(toolName, toolInput),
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

    const q = query({
      prompt: input.iterate(),
      options: {
        cwd,
        resume: sessionId,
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
      status: { sessionId, state: 'idle' },
      interrupted: false,
    };
    this.runners.set(sessionId, runner);
    void this.consume(runner);
    logger.info(`Started agent runner for ${sessionId} in ${cwd}`);
    return runner;
  }

  /** Drain SDK messages; the chat view itself renders from the JSONL file. */
  private async consume(runner: Runner): Promise<void> {
    try {
      for await (const msg of runner.query) {
        if (msg.type === 'result') {
          const failed = msg.subtype !== 'success' && !runner.interrupted;
          Object.assign(runner, { interrupted: false });
          this.setStatus(runner, {
            sessionId: runner.sessionId,
            state: 'idle',
            error: failed ? `Run ended: ${msg.subtype}` : undefined,
          });
        }
      }
    } catch (error) {
      logger.error(`Agent runner for ${runner.sessionId} failed`, error);
      this.setStatus(runner, {
        sessionId: runner.sessionId,
        state: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (this.runners.get(runner.sessionId) === runner) {
        this.runners.delete(runner.sessionId);
        this.denyPendingFor(runner.sessionId);
        if (runner.status.state === 'running') {
          this.emit('status', { sessionId: runner.sessionId, state: 'idle' });
        }
      }
    }
  }

  private setStatus(runner: Runner, status: AgentSessionStatus): void {
    Object.assign(runner, { status });
    this.emit('status', status);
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
function summarizeToolInput(toolName: string, input: Record<string, unknown>): string {
  const str = (key: string): string | undefined =>
    typeof input[key] === 'string' ? input[key] : undefined;
  const value =
    str('command') ?? str('file_path') ?? str('path') ?? str('url') ?? str('pattern') ?? undefined;
  if (value) return value.length > 400 ? `${value.slice(0, 400)}…` : value;
  const json = JSON.stringify(input);
  return json.length > 400 ? `${json.slice(0, 400)}…` : json;
}
