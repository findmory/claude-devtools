/**
 * Asks the main process which mentioned paths the file viewer can show.
 *
 * Paths asked for in the same tick go out as one call per project root, and
 * answers are cached so links do not re-ask on every render. Viewable answers
 * are kept; refusals are re-checked after NEGATIVE_TTL_MS in case the file
 * appears later.
 */

import type { FileViewability } from '@shared/types/api';

/** How long a refusal is trusted */
export const NEGATIVE_TTL_MS = 10_000;

export type CheckViewableFn = (
  paths: string[],
  projectRoot: string | null
) => Promise<Record<string, FileViewability>>;

export interface ViewabilityChecker {
  check: (path: string, projectRoot: string | null) => Promise<FileViewability>;
  /** Cached answer, or undefined when unknown, pending or stale */
  peek: (path: string, projectRoot: string | null) => FileViewability | undefined;
}

interface CacheEntry {
  promise: Promise<FileViewability>;
  result?: FileViewability;
  checkedAt?: number;
}

interface Batch {
  projectRoot: string | null;
  resolvers: Map<string, (result: FileViewability) => void>;
}

const NOT_VIEWABLE: FileViewability = { viewable: false };

export function createViewabilityChecker(
  checkViewable: CheckViewableFn,
  now: () => number = Date.now
): ViewabilityChecker {
  const cache = new Map<string, CacheEntry>();
  const batches = new Map<string, Batch>();
  let flushScheduled = false;

  const keyOf = (path: string, projectRoot: string | null): string =>
    `${projectRoot ?? ''}\u0000${path}`;

  const isFresh = (entry: CacheEntry): boolean =>
    entry.result === undefined ||
    entry.result.viewable ||
    now() - (entry.checkedAt ?? 0) < NEGATIVE_TTL_MS;

  const flush = (): void => {
    flushScheduled = false;
    const pending = [...batches.values()];
    batches.clear();
    for (const { projectRoot, resolvers } of pending) {
      void checkViewable([...resolvers.keys()], projectRoot)
        .catch((): Record<string, FileViewability> => ({}))
        .then((results) => {
          for (const [path, resolve] of resolvers) resolve(results[path] ?? NOT_VIEWABLE);
        });
    }
  };

  const check = (path: string, projectRoot: string | null): Promise<FileViewability> => {
    const key = keyOf(path, projectRoot);
    const existing = cache.get(key);
    if (existing && isFresh(existing)) return existing.promise;

    const entry = {} as CacheEntry;
    entry.promise = new Promise<FileViewability>((resolve) => {
      const rootKey = projectRoot ?? '';
      let batch = batches.get(rootKey);
      if (!batch) {
        batch = { projectRoot, resolvers: new Map() };
        batches.set(rootKey, batch);
      }
      batch.resolvers.set(path, (result) => {
        entry.result = result;
        entry.checkedAt = now();
        resolve(result);
      });
    });
    cache.set(key, entry);

    if (!flushScheduled) {
      flushScheduled = true;
      queueMicrotask(flush);
    }
    return entry.promise;
  };

  const peek = (path: string, projectRoot: string | null): FileViewability | undefined => {
    const entry = cache.get(keyOf(path, projectRoot));
    return entry && isFresh(entry) ? entry.result : undefined;
  };

  return { check, peek };
}
