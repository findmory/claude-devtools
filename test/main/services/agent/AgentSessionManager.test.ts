import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AgentSessionManager,
  buildUserContent,
  SIGN_IN_MESSAGE,
} from '../../../../src/main/services/agent/AgentSessionManager';

import type { AgentPermissionMode, AgentSessionStatus } from '../../../../src/shared/types/api';

const SESSION = '11111111-2222-3333-4444-555555555555';
const CWD = '/work/project';

type Options = Record<string, unknown> & {
  canUseTool?: (
    tool: string,
    input: Record<string, unknown>,
    opts: { signal: AbortSignal; title?: string; suggestions?: unknown[] }
  ) => Promise<Record<string, unknown>>;
};

/** Fake SDK query: the test pushes SDK messages; prompts from the input stream are recorded. */
function createFakeSdk() {
  const calls: {
    options: Options;
    prompts: unknown[];
    push: (msg: unknown) => void;
    end: () => void;
    fail: (error: Error) => void;
    closed: boolean;
    interrupts: number;
    modeSets: string[];
    modelSets: (string | undefined)[];
    mcpToggles: [string, boolean][];
    requests: Record<string, unknown>[];
  }[] = [];
  /** What setPermissionMode reports back (the CLI may pick a different mode) */
  const control = {
    modeReply: null as string | null,
    /** Give queries the internal control-request method plugin panes use */
    surface: false,
    /** Pane roster the CLI reports right after the attach */
    roster: { panes: [] as unknown[], shown_id: null as string | null },
    /** Make ui_attach fail */
    attachError: null as Error | null,
  };

  const query = vi.fn(
    ({
      prompt,
      options,
    }: {
      prompt: AsyncIterable<{ message: { content: unknown } }>;
      options: Options;
    }) => {
      const queue: unknown[] = [];
      let wake: (() => void) | null = null;
      let ended = false;
      let failure: Error | null = null;
      const call = {
        options,
        prompts: [] as unknown[],
        push: (msg: unknown) => {
          queue.push(msg);
          wake?.();
        },
        end: () => {
          ended = true;
          wake?.();
        },
        fail: (error: Error) => {
          failure = error;
          wake?.();
        },
        closed: false,
        interrupts: 0,
        modeSets: [] as string[],
        modelSets: [] as (string | undefined)[],
        mcpToggles: [] as [string, boolean][],
        requests: [] as Record<string, unknown>[],
      };
      calls.push(call);

      const request = vi.fn((body: Record<string, unknown>) => {
        call.requests.push(body);
        switch (body.subtype) {
          case 'ui_attach':
            return control.attachError
              ? Promise.reject(control.attachError)
              : Promise.resolve({ response: { surfaces: ['desktop'] } });
          case 'ui_panes':
            return Promise.resolve({ response: control.roster });
          case 'ui_render':
            return Promise.resolve({
              response: { tree: { type: 'Text', children: [`pane ${String(body.instance_id)}`] } },
            });
          default:
            return Promise.resolve({ response: { handled: true } });
        }
      });

      void (async () => {
        for await (const m of prompt) call.prompts.push(m.message.content);
      })();

      return {
        async *[Symbol.asyncIterator]() {
          while (true) {
            if (queue.length > 0) {
              yield queue.shift();
              continue;
            }
            if (failure) throw failure;
            if (ended) return;
            await new Promise<void>((r) => (wake = r));
            wake = null;
          }
        },
        interrupt: vi.fn(() => {
          call.interrupts += 1;
          return Promise.resolve();
        }),
        supportedCommands: vi.fn(() =>
          Promise.resolve([
            { name: 'compact', description: 'Free up context', argumentHint: '', builtin: true },
            { name: '__internal', description: 'hidden', argumentHint: '' },
          ])
        ),
        supportedModels: vi.fn(() =>
          Promise.resolve([
            { value: 'default', displayName: 'Default', description: 'Recommended' },
            {
              value: 'opus',
              resolvedModel: 'claude-opus-5-5',
              displayName: 'Opus',
              description: 'Most capable',
            },
          ])
        ),
        setPermissionMode: vi.fn((mode: string) => {
          call.modeSets.push(mode);
          return Promise.resolve({ mode: control.modeReply ?? mode });
        }),
        setModel: vi.fn((model?: string) => {
          call.modelSets.push(model);
          return Promise.resolve();
        }),
        mcpServerStatus: vi.fn(() =>
          Promise.resolve([
            { name: 'github', status: 'connected', scope: 'user', tools: [{ name: 'a' }] },
          ])
        ),
        toggleMcpServer: vi.fn((name: string, enabled: boolean) => {
          call.mcpToggles.push([name, enabled]);
          return Promise.resolve();
        }),
        reconnectMcpServer: vi.fn(() => Promise.resolve()),
        initializationResult: vi.fn(() => Promise.resolve({})),
        ...(control.surface ? { request } : {}),
        close: vi.fn(() => {
          call.closed = true;
          call.end();
        }),
      };
    }
  );

  return { sdk: { query } as never, calls, control };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AgentSessionManager', () => {
  let fake: ReturnType<typeof createFakeSdk>;
  let elsewhere: Set<string>;
  let manager: AgentSessionManager;
  let statuses: AgentSessionStatus[];
  let newSessions: Set<string>;
  let defaults: { permissionMode?: 'default' | 'acceptEdits' | 'plan'; model?: string };
  let appMode: AgentPermissionMode | undefined;

  beforeEach(() => {
    fake = createFakeSdk();
    elsewhere = new Set();
    newSessions = new Set();
    defaults = {};
    appMode = undefined;
    manager = new AgentSessionManager({
      loadSdk: () => Promise.resolve(fake.sdk),
      resolveExecutable: () => Promise.resolve('/usr/local/bin/claude'),
      registry: { isRunningElsewhere: (id) => elsewhere.has(id), refresh: () => Promise.resolve() },
      isDirectory: () => true,
      idleTimeoutMs: 60_000,
      readDefaults: () => defaults,
      appDefaultMode: () => appMode,
      sessionFileExists: (id) => !newSessions.has(id),
    });
    statuses = [];
    manager.on('status', (s) => statuses.push(s));
  });

  afterEach(() => {
    manager.closeAll();
    vi.useRealTimers();
  });

  it('resumes the session with the installed CLI and the CLI-equivalent settings', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hello' });
    await flush();

    const { options, prompts } = fake.calls[0];
    expect(options.resume).toBe(SESSION);
    expect(options.cwd).toBe(CWD);
    expect(options.pathToClaudeCodeExecutable).toBe('/usr/local/bin/claude');
    expect(options.systemPrompt).toEqual({ type: 'preset', preset: 'claude_code' });
    expect(options.settingSources).toEqual(['user', 'project', 'local']);
    expect(prompts).toEqual(['hello']);
    expect(manager.getStatus(SESSION).state).toBe('running');
  });

  it('starts a session with no file yet under its own ID instead of resuming', async () => {
    newSessions.add(SESSION);
    await manager.sendPrompt(SESSION, CWD, { text: 'hello' });
    await flush();

    const { options, prompts } = fake.calls[0];
    expect(options.sessionId).toBe(SESSION);
    expect(options.resume).toBeUndefined();
    expect(options.cwd).toBe(CWD);
    expect(prompts).toEqual(['hello']);
  });

  it('omits the executable when no installed CLI is found', async () => {
    manager = new AgentSessionManager({
      loadSdk: () => Promise.resolve(fake.sdk),
      resolveExecutable: () => Promise.resolve(undefined),
      isDirectory: () => true,
    });
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(fake.calls[0].options).not.toHaveProperty('pathToClaudeCodeExecutable');
  });

  it('reuses one process for follow-up prompts', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    fake.calls[0].push({ type: 'result', subtype: 'success' });
    await flush();
    await manager.sendPrompt(SESSION, CWD, { text: 'two' });
    await flush();
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].prompts).toEqual(['one', 'two']);
  });

  it('refuses to drive a session running in another process', async () => {
    elsewhere.add(SESSION);
    await expect(manager.sendPrompt(SESSION, CWD, { text: 'hi' })).rejects.toThrow(
      /another Claude Code/
    );
    expect(fake.calls).toHaveLength(0);
    expect(manager.getStatus(SESSION).runningElsewhere).toBe(true);
  });

  it('goes idle on a successful result and reports failures', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].push({ type: 'result', subtype: 'success' });
    await flush();
    expect(manager.getStatus(SESSION)).toMatchObject({ state: 'idle', error: undefined });

    await manager.sendPrompt(SESSION, CWD, { text: 'again' });
    fake.calls[0].push({ type: 'result', subtype: 'error_max_turns' });
    await flush();
    expect(manager.getStatus(SESSION).error).toMatch(/error_max_turns/);
  });

  it('stays running while the CLI reports more queued turns', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    await manager.sendPrompt(SESSION, CWD, { text: 'steer' });
    fake.calls[0].push({ type: 'result', subtype: 'success', queued_turn_count: 1 });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('running');

    fake.calls[0].push({ type: 'result', subtype: 'success', queued_turn_count: 0 });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('idle');
  });

  it('goes idle on an interrupted result even when more turns are queued', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    await manager.interrupt(SESSION);
    fake.calls[0].push({ type: 'result', subtype: 'error_during_execution', queued_turn_count: 2 });
    await flush();
    expect(manager.getStatus(SESSION)).toMatchObject({ state: 'idle', error: undefined });
  });

  it('goes idle on a failed result even when more turns are queued', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    fake.calls[0].push({ type: 'result', subtype: 'error_max_turns', queued_turn_count: 2 });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('idle');
    expect(manager.getStatus(SESSION).error).toMatch(/error_max_turns/);
  });

  it('ignores an interrupt that arrives while idle', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'one' });
    fake.calls[0].push({ type: 'result', subtype: 'success' });
    await flush();
    expect(manager.getStatus(SESSION).state).toBe('idle');

    await manager.interrupt(SESSION);
    await manager.sendPrompt(SESSION, CWD, { text: 'two' });
    fake.calls[0].push({ type: 'result', subtype: 'error_max_turns' });
    await flush();
    expect(manager.getStatus(SESSION).error).toMatch(/error_max_turns/);
  });

  it('does not report an interrupt as an error', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'long task' });
    await manager.interrupt(SESSION);
    fake.calls[0].push({ type: 'result', subtype: 'error_during_execution' });
    await flush();
    expect(fake.calls[0].interrupts).toBe(1);
    expect(manager.getStatus(SESSION)).toMatchObject({ state: 'idle', error: undefined });
  });

  it('routes permission prompts and applies the answer', async () => {
    const requests: string[] = [];
    manager.on('permission', (r) => requests.push(r.requestId));
    await manager.sendPrompt(SESSION, CWD, { text: 'write a file' });

    const { canUseTool } = fake.calls[0].options;
    const decision = canUseTool!(
      'Write',
      { file_path: '/work/project/a.txt' },
      { signal: new AbortController().signal, title: 'Claude wants to write a.txt' }
    );
    await flush();

    const [request] = manager.getPendingPermissions(SESSION);
    expect(request).toMatchObject({ toolName: 'Write', detail: '/work/project/a.txt' });
    manager.respondPermission(requests[0], { type: 'deny' });
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(manager.getPendingPermissions(SESSION)).toHaveLength(0);
  });

  it('closing a session stops its process and denies pending prompts', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    const decision = fake.calls[0].options.canUseTool!(
      'Bash',
      { command: 'ls' },
      { signal: new AbortController().signal }
    );
    manager.closeSession(SESSION);

    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(fake.calls[0].closed).toBe(true);
    expect(manager.getActiveSessionIds()).toEqual([]);
  });

  it('stops an idle process after the timeout and restarts on the next prompt', async () => {
    vi.useFakeTimers();
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].push({ type: 'result', subtype: 'success' });
    await vi.advanceTimersByTimeAsync(0);
    expect(manager.getActiveSessionIds()).toEqual([SESSION]);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fake.calls[0].closed).toBe(true);
    expect(manager.getActiveSessionIds()).toEqual([]);

    await manager.sendPrompt(SESSION, CWD, { text: 'back again' });
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[1].options.resume).toBe(SESSION);
  });

  it('does not stop a process that is still running', async () => {
    vi.useFakeTimers();
    await manager.sendPrompt(SESSION, CWD, { text: 'long task' });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fake.calls[0].closed).toBe(false);
  });

  it('forgets a process that exits on its own', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].end();
    await flush();
    expect(manager.getActiveSessionIds()).toEqual([]);
    expect(statuses.at(-1)?.state).toBe('idle');
  });

  it('sends images as content blocks before the text', async () => {
    await manager.sendPrompt(SESSION, CWD, {
      text: 'what is this?',
      images: [{ mediaType: 'image/png', data: 'iVBORw0KGgo=' }],
    });
    await flush();
    expect(fake.calls[0].prompts[0]).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } },
      { type: 'text', text: 'what is this?' },
    ]);
  });

  it('lists commands from a short-lived probe and caches them per folder', async () => {
    const first = await manager.getCommands(SESSION, CWD);
    expect(first.map((c) => c.name)).toEqual(['compact']);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].options.resume).toBeUndefined();
    expect(fake.calls[0].closed).toBe(true);

    await manager.getCommands(SESSION, CWD);
    expect(fake.calls).toHaveLength(1);
  });

  it("asks the session's own process for commands when it is running", async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    const commands = await manager.getCommands(SESSION, CWD);
    expect(commands.map((c) => c.name)).toEqual(['compact']);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].closed).toBe(false);
  });
  async function askPermission(
    tool: string,
    input: Record<string, unknown>,
    opts: { suggestions?: unknown[]; title?: string } = {}
  ) {
    await manager.sendPrompt(SESSION, CWD, { text: 'go' });
    const result = fake.calls[0].options.canUseTool!(tool, input, {
      signal: new AbortController().signal,
      ...opts,
    });
    await flush();
    const [request] = manager.getPendingPermissions(SESSION);
    return { request, result };
  }

  it('"Always allow" returns the CLI suggestions kept in the main process', async () => {
    const suggestions = [
      {
        type: 'addRules',
        rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }],
        behavior: 'allow',
        destination: 'localSettings',
      },
    ];
    const { request, result } = await askPermission(
      'Bash',
      { command: 'npm test' },
      { suggestions }
    );
    expect(request).toMatchObject({
      kind: 'tool',
      alwaysAllowLabel: 'Always allow Bash(npm test:*) in this project',
    });
    manager.respondPermission(request.requestId, { type: 'allow', always: true });
    await expect(result).resolves.toEqual({
      behavior: 'allow',
      updatedInput: { command: 'npm test' },
      updatedPermissions: suggestions,
    });
  });

  it('denies with a note so Claude continues, and without one so it stops', async () => {
    const first = await askPermission('Bash', { command: 'rm -rf build' });
    manager.respondPermission(first.request.requestId, { type: 'deny', message: 'use make clean' });
    await expect(first.result).resolves.toMatchObject({
      behavior: 'deny',
      interrupt: false,
      message: expect.stringContaining('use make clean'),
    });

    const second = fake.calls[0].options.canUseTool!(
      'Bash',
      { command: 'ls' },
      { signal: new AbortController().signal }
    );
    await flush();
    const [request] = manager.getPendingPermissions(SESSION);
    manager.respondPermission(request.requestId, { type: 'deny' });
    await expect(second).resolves.toMatchObject({ behavior: 'deny', interrupt: true });
  });

  it('turns AskUserQuestion into a question and returns the answers', async () => {
    const input = {
      questions: [
        {
          question: 'Which color?',
          header: 'Color',
          multiSelect: false,
          options: [
            { label: 'Red', description: 'warm' },
            { label: 'Blue', description: 'cool' },
          ],
        },
      ],
    };
    const { request, result } = await askPermission('AskUserQuestion', input);
    expect(request).toMatchObject({ kind: 'question', questions: [{ question: 'Which color?' }] });

    expect(() => manager.respondPermission(request.requestId, { type: 'allow' })).toThrow(
      /does not fit/
    );
    manager.respondPermission(request.requestId, {
      type: 'answer',
      answers: { 'Which color?': 'Blue', 'Not asked': 'x' },
    });
    await expect(result).resolves.toEqual({
      behavior: 'allow',
      updatedInput: { ...input, answers: { 'Which color?': 'Blue' } },
    });
  });

  it('approves a plan and can switch the session to accept edits', async () => {
    const { request, result } = await askPermission('ExitPlanMode', { plan: '1. Do it' });
    expect(request).toMatchObject({ kind: 'plan', plan: '1. Do it' });
    manager.respondPermission(request.requestId, { type: 'approvePlan', mode: 'acceptEdits' });
    await expect(result).resolves.toMatchObject({
      behavior: 'allow',
      updatedPermissions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }],
    });
  });

  it('shows the settings default mode and model before the process starts', () => {
    defaults = { permissionMode: 'acceptEdits', model: 'opus' };
    manager.rememberCwd(SESSION, CWD);
    expect(manager.getStatus(SESSION)).toMatchObject({
      permissionMode: 'acceptEdits',
      model: 'opus',
    });
  });

  it('shows and starts in the app default mode over the settings default', async () => {
    defaults = { permissionMode: 'acceptEdits', model: 'opus' };
    appMode = 'auto';
    manager.rememberCwd(SESSION, CWD);
    expect(manager.getStatus(SESSION)).toMatchObject({ permissionMode: 'auto', model: 'opus' });

    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(fake.calls[0].options).toMatchObject({ permissionMode: 'auto' });
  });

  it('lets a mode picked for the session win over the app default', async () => {
    appMode = 'auto';
    await manager.setPermissionMode(SESSION, CWD, 'plan');
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(fake.calls[0].options).toMatchObject({ permissionMode: 'plan' });
  });

  it('leaves the mode to the CLI when no app default is set', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(fake.calls[0].options.permissionMode).toBeUndefined();
  });

  it('tracks the mode and model the CLI reports', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].push({
      type: 'system',
      subtype: 'init',
      permissionMode: 'plan',
      model: 'claude-opus-5-5',
    });
    await flush();
    expect(manager.getStatus(SESSION)).toMatchObject({
      permissionMode: 'plan',
      model: 'claude-opus-5-5',
    });

    fake.calls[0].push({
      type: 'system',
      subtype: 'status',
      status: null,
      permissionMode: 'default',
    });
    await flush();
    expect(statuses.at(-1)?.permissionMode).toBe('default');
  });

  it('applies a mode picked while no process runs to the next start', async () => {
    await expect(manager.setPermissionMode(SESSION, CWD, 'plan')).resolves.toBe('plan');
    expect(fake.calls).toHaveLength(0);
    expect(manager.getStatus(SESSION).permissionMode).toBe('plan');

    await manager.setModel(SESSION, CWD, 'opus');
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(fake.calls[0].options).toMatchObject({ permissionMode: 'plan', model: 'opus' });
  });

  it('records the mode the running CLI reports back, not the one asked for', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.control.modeReply = 'default';
    await expect(manager.setPermissionMode(SESSION, CWD, 'auto')).resolves.toBe('default');
    expect(fake.calls[0].modeSets).toEqual(['auto']);
    expect(manager.getStatus(SESSION).permissionMode).toBe('default');
  });

  it('never switches to bypassPermissions', async () => {
    await expect(manager.setPermissionMode(SESSION, CWD, 'bypassPermissions')).rejects.toThrow(
      /Cannot switch/
    );
  });

  it('switches the model of a running process', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    await manager.setModel(SESSION, CWD, null);
    expect(fake.calls[0].modelSets).toEqual([undefined]);
  });

  it('lists models from the probe', async () => {
    const models = await manager.getModels(SESSION, CWD);
    expect(models.map((m) => m.value)).toEqual(['default', 'opus']);
    expect(models[1].resolvedModel).toBe('claude-opus-5-5');
  });

  it('starts the process without a prompt to list and toggle MCP servers', async () => {
    const servers = await manager.getMcpServers(SESSION, CWD);
    expect(servers).toEqual([{ name: 'github', status: 'connected', scope: 'user', toolCount: 1 }]);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].prompts).toEqual([]);
    expect(manager.getStatus(SESSION).state).toBe('idle');

    await manager.toggleMcpServer(SESSION, CWD, 'github', false);
    expect(fake.calls[0].mcpToggles).toEqual([['github', false]]);
  });

  it('starts one process when two calls race', async () => {
    await Promise.all([
      manager.getMcpServers(SESSION, CWD),
      manager.getMcpServers(SESSION, CWD),
      manager.sendPrompt(SESSION, CWD, { text: 'hi' }),
    ]);
    expect(fake.calls).toHaveLength(1);
  });

  it('reports API errors that end with a "success" result', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].push({
      type: 'result',
      subtype: 'success',
      is_error: true,
      result: 'API Error: 529 Overloaded',
    });
    await flush();
    expect(manager.getStatus(SESSION).error).toBe('API Error: 529 Overloaded');
  });

  it('points to /login when Claude Code is not signed in', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].push({ type: 'assistant', error: 'authentication_failed', message: {} });
    // Shape seen from Claude Code 2.1.341 with an invalid ANTHROPIC_API_KEY
    fake.calls[0].push({
      type: 'result',
      subtype: 'success',
      is_error: true,
      result: 'Invalid API key · Fix external API key',
    });
    await flush();
    expect(manager.getStatus(SESSION).error).toMatch(
      /could not sign in \(Invalid API key · Fix external API key\)\. .*\/login/
    );
  });

  it('points to /login when the process fails on sign-in', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    fake.calls[0].fail(new Error('Not logged in · Please run /login'));
    await flush();
    // The process is gone; the last status event carries the error.
    expect(statuses.at(-1)).toMatchObject({ state: 'error', error: SIGN_IN_MESSAGE });
    // The failure is logged; clear it so the console check passes.
    vi.mocked(console.error).mockClear();
  });
});

describe('AgentSessionManager plugin panes', () => {
  let fake: ReturnType<typeof createFakeSdk>;
  let manager: AgentSessionManager;
  const pane = { id: 'source-control', title: 'Source Control', plugin: 'source-control' };

  beforeEach(() => {
    fake = createFakeSdk();
    fake.control.surface = true;
    manager = new AgentSessionManager({
      loadSdk: () => Promise.resolve(fake.sdk),
      resolveExecutable: () => Promise.resolve('/usr/local/bin/claude'),
      isDirectory: () => true,
      idleTimeoutMs: 60_000,
      readDefaults: () => ({}),
    });
  });

  afterEach(() => manager.closeAll());

  it('attaches as a pane-docking surface before the first prompt is sent', async () => {
    await manager.sendPrompt(SESSION, CWD, { text: '/git' });
    await flush();
    const call = fake.calls[0];
    expect(call.requests[0]).toMatchObject({
      subtype: 'ui_attach',
      surface: 'desktop',
      viewport: { isFullscreen: true },
    });
    expect(call.prompts).toEqual(['/git']);
  });

  it('tracks the roster the CLI pushes and redraw notices', async () => {
    const rosters: unknown[] = [];
    const redraws: unknown[] = [];
    manager.on('pluginPanes', (s) => rosters.push(s));
    manager.on('pluginInvalidate', (d) => redraws.push(d));
    await manager.sendPrompt(SESSION, CWD, { text: '/git' });
    const call = fake.calls[0];

    call.push({ type: 'system', subtype: 'ui_panes', panes: [pane], shown_id: pane.id });
    call.push({
      type: 'system',
      subtype: 'ui_invalidate',
      instances: [{ surface: 'desktop', component: 'Pane', instance_id: pane.id }],
    });
    await flush();

    expect(rosters).toEqual([{ sessionId: SESSION, panes: [pane], shownId: pane.id }]);
    expect(redraws).toEqual([{ sessionId: SESSION }]);
    expect(manager.getPluginPanes(SESSION).panes).toEqual([pane]);
  });

  it('picks up panes already open when it attaches', async () => {
    fake.control.roster = { panes: [pane], shown_id: pane.id };
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    expect(manager.getPluginPanes(SESSION)).toEqual({
      sessionId: SESSION,
      panes: [pane],
      shownId: pane.id,
    });
  });

  it('renders panes and forwards actions only for open panes', async () => {
    fake.control.roster = { panes: [pane], shown_id: pane.id };
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });

    await expect(manager.renderPluginPane(SESSION, pane.id, 50)).resolves.toEqual({
      type: 'Text',
      children: ['pane source-control'],
    });
    await expect(manager.renderPluginPane(SESSION, 'other', 50)).resolves.toBeNull();

    await manager.pluginAction(SESSION, pane.id, {
      type: 'press',
      press: { plugin: 'source-control', handle: 3 },
      key: 'tool:fetch',
    });
    expect(fake.calls[0].requests.at(-1)).toMatchObject({
      subtype: 'ui_press',
      handle: 3,
      key: 'tool:fetch',
    });
    await expect(
      manager.pluginAction(SESSION, 'other', {
        type: 'press',
        press: { plugin: 'x', handle: 1 },
      })
    ).rejects.toThrow(/no longer open/);

    await manager.closePluginPane(SESSION, pane.id);
    expect(fake.calls[0].requests.at(-1)).toEqual({ subtype: 'ui_close', id: pane.id });
  });

  it('clears panes when the process stops', async () => {
    fake.control.roster = { panes: [pane], shown_id: pane.id };
    const rosters: { panes: unknown[] }[] = [];
    manager.on('pluginPanes', (s) => rosters.push(s));
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    manager.closeSession(SESSION);
    expect(rosters.at(-1)?.panes).toEqual([]);
    expect(manager.getPluginPanes(SESSION).panes).toEqual([]);
  });

  it('keeps working without panes when the attach fails', async () => {
    fake.control.attachError = new Error('unknown subtype');
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    await flush();
    expect(fake.calls[0].prompts).toEqual(['hi']);
    await expect(manager.renderPluginPane(SESSION, pane.id, 50)).resolves.toBeNull();
    expect(vi.mocked(console.warn)).toHaveBeenCalledWith(
      '[Service:AgentSessionManager]',
      expect.stringContaining('Plugin panes unavailable')
    );
    vi.mocked(console.warn).mockClear();
  });

  it('skips the attach when the SDK has no control-request method', async () => {
    fake.control.surface = false;
    await manager.sendPrompt(SESSION, CWD, { text: 'hi' });
    await flush();
    expect(fake.calls[0].requests).toEqual([]);
    expect(fake.calls[0].prompts).toEqual(['hi']);
  });
});

describe('buildUserContent', () => {
  it('keeps text-only prompts as a plain string', () => {
    expect(buildUserContent({ text: '/compact' })).toBe('/compact');
  });

  it('allows images without text', () => {
    expect(
      buildUserContent({ text: ' ', images: [{ mediaType: 'image/gif', data: 'R0lG' }] })
    ).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/gif', data: 'R0lG' } },
    ]);
  });

  it('rejects empty prompts, unsupported types and oversized images', () => {
    expect(() => buildUserContent({ text: '  ' })).toThrow(/empty/);
    expect(() =>
      buildUserContent({
        text: 'x',
        images: [{ mediaType: 'image/bmp' as 'image/png', data: 'x' }],
      })
    ).toThrow(/Unsupported/);
    expect(() =>
      buildUserContent({
        text: 'x',
        images: [{ mediaType: 'image/png', data: 'a'.repeat(5 * 1024 * 1024 + 1) }],
      })
    ).toThrow(/5 MB/);
  });
});
