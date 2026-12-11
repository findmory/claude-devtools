import { describe, expect, it, vi } from 'vitest';

import {
  createViewabilityChecker,
  NEGATIVE_TTL_MS,
} from '../../../src/renderer/utils/fileViewability';

import type { FileViewability } from '../../../src/shared/types/api';

const yes = (path: string): FileViewability => ({
  viewable: true,
  resolvedPath: path,
  kind: 'text',
});

describe('createViewabilityChecker', () => {
  it('sends paths asked for in the same tick as one call', async () => {
    const check = vi.fn((paths: string[]) =>
      Promise.resolve(Object.fromEntries(paths.map((p) => [p, yes(p)])))
    );
    const checker = createViewabilityChecker(check);

    const [a, b] = await Promise.all([checker.check('/a.md', '/p'), checker.check('/b.md', '/p')]);

    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith(['/a.md', '/b.md'], '/p');
    expect(a.viewable && b.viewable).toBe(true);
  });

  it('sends one call per project root', async () => {
    const check = vi.fn((paths: string[]) =>
      Promise.resolve(Object.fromEntries(paths.map((p) => [p, yes(p)])))
    );
    const checker = createViewabilityChecker(check);
    await Promise.all([checker.check('/a.md', '/p'), checker.check('/a.md', '/q')]);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('caches a viewable answer', async () => {
    const check = vi.fn((paths: string[]) =>
      Promise.resolve(Object.fromEntries(paths.map((p) => [p, yes(p)])))
    );
    const checker = createViewabilityChecker(check);
    expect(checker.peek('/a.md', '/p')).toBeUndefined();
    await checker.check('/a.md', '/p');
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(1);
    expect(checker.peek('/a.md', '/p')).toEqual(yes('/a.md'));
  });

  it('re-checks a refusal after the negative TTL', async () => {
    let time = 0;
    const check = vi.fn(() => Promise.resolve({}));
    const checker = createViewabilityChecker(check, () => time);

    expect(await checker.check('/a.md', '/p')).toEqual({ viewable: false });
    time = NEGATIVE_TTL_MS - 1;
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(1);

    time = NEGATIVE_TTL_MS + 1;
    expect(checker.peek('/a.md', '/p')).toBeUndefined();
    await checker.check('/a.md', '/p');
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('treats a failed call as not viewable', async () => {
    const checker = createViewabilityChecker(() => Promise.reject(new Error('ipc down')));
    expect(await checker.check('/a.md', '/p')).toEqual({ viewable: false });
  });
});
