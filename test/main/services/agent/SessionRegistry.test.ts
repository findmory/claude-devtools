import { describe, expect, it } from 'vitest';

import {
  computeExternalSessionIds,
  parseRegistryEntry,
} from '../../../../src/main/services/agent/SessionRegistry';

describe('parseRegistryEntry', () => {
  it('reads pid and sessionId', () => {
    const raw = JSON.stringify({
      pid: 42,
      sessionId: 'abc',
      kind: 'interactive',
      entrypoint: 'cli',
    });
    expect(parseRegistryEntry(raw)).toEqual({ pid: 42, sessionId: 'abc' });
  });

  it('rejects malformed files', () => {
    expect(parseRegistryEntry('not json')).toBeNull();
    expect(parseRegistryEntry(JSON.stringify({ pid: '42', sessionId: 'abc' }))).toBeNull();
    expect(parseRegistryEntry(JSON.stringify({ pid: 42 }))).toBeNull();
  });
});

describe('computeExternalSessionIds', () => {
  const APP_PID = 1000;
  const alive = (pids: number[]) => (pid: number) => pids.includes(pid);

  it('treats a terminal process as external', () => {
    const result = computeExternalSessionIds(
      [{ pid: 10, sessionId: 's1' }],
      alive([10]),
      new Map([[10, 500]]),
      APP_PID
    );
    expect([...result]).toEqual(['s1']);
  });

  it("ignores the app's own CLI processes", () => {
    const result = computeExternalSessionIds(
      [{ pid: 11, sessionId: 's1' }],
      alive([11]),
      new Map([[11, APP_PID]]),
      APP_PID
    );
    expect(result.size).toBe(0);
  });

  it('flags a session open in a terminal even while the app also runs it', () => {
    const result = computeExternalSessionIds(
      [
        { pid: 11, sessionId: 's1' },
        { pid: 12, sessionId: 's1' },
      ],
      alive([11, 12]),
      new Map([
        [11, APP_PID],
        [12, 500],
      ]),
      APP_PID
    );
    expect([...result]).toEqual(['s1']);
  });

  it('ignores stale entries whose process is gone', () => {
    const result = computeExternalSessionIds(
      [{ pid: 13, sessionId: 's2' }],
      alive([]),
      new Map(),
      APP_PID
    );
    expect(result.size).toBe(0);
  });
});
