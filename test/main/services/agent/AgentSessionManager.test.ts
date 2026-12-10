import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AgentSessionManager,
  buildUserContent,
} from '../../../../src/main/services/agent/AgentSessionManager';

import type { AgentSessionStatus } from '../../../../src/shared/types/api';

const SESSION = '11111111-2222-3333-4444-555555555555';
const CWD = '/work/project';

type Options = Record<string, unknown> & {
  canUseTool?: (
    tool: string,
    input: Record<string, unknown>,
    opts: { signal: AbortSignal; title?: string }
  ) => Promise<{ behavior: string; message?: string }>;
};

/** Fake SDK query: the test pushes SDK messages; prompts from the input stream are recorded. */
function createFakeSdk() {
  const calls: {
    options: Options;
    prompts: unknown[];
    push: (msg: unknown) => void;
    end: () => void;
    closed: boolean;
    interrupts: number;
  }[] = [];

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
        closed: false,
        interrupts: 0,
      };
      calls.push(call);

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
        close: vi.fn(() => {
          call.closed = true;
          call.end();
        }),
      };
    }
  );

  return { sdk: { query } as never, calls };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AgentSessionManager', () => {
  let fake: ReturnType<typeof createFakeSdk>;
  let elsewhere: Set<string>;
  let manager: AgentSessionManager;
  let statuses: AgentSessionStatus[];

  beforeEach(() => {
    fake = createFakeSdk();
    elsewhere = new Set();
    manager = new AgentSessionManager({
      loadSdk: () => Promise.resolve(fake.sdk),
      resolveExecutable: () => Promise.resolve('/usr/local/bin/claude'),
      registry: { isRunningElsewhere: (id) => elsewhere.has(id), refresh: () => Promise.resolve() },
      isDirectory: () => true,
      idleTimeoutMs: 60_000,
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
    manager.respondPermission(requests[0], false);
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
