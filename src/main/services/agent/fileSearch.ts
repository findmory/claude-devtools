/**
 * File and folder search for the composer's `@` mentions.
 *
 * Lists the session's working directory with `git ls-files` (tracked plus
 * untracked, minus ignored), falling back to a bounded directory walk outside
 * git repos. Results are cached briefly per directory and ranked in memory.
 */

import { createLogger } from '@shared/utils/logger';
import { execFile } from 'child_process';
import { readdir } from 'fs/promises';
import { join, posix } from 'path';

import type { AgentFileMatch } from '@shared/types/api';

const logger = createLogger('Service:fileSearch');

const CACHE_TTL_MS = 30_000;
const MAX_WALK_ENTRIES = 20_000;
const WALK_SKIP = new Set(['.git', 'node_modules', 'dist', 'out', 'build', '.next', '.venv']);

interface PathIndex {
  files: string[];
  dirs: string[];
  loadedAt: number;
}

/** Every parent folder of the given relative file paths (posix separators). */
export function deriveFolders(files: readonly string[]): string[] {
  const dirs = new Set<string>();
  for (const file of files) {
    let dir = posix.dirname(file);
    while (dir !== '.' && dir !== '/' && !dirs.has(dir)) {
      dirs.add(dir);
      dir = posix.dirname(dir);
    }
  }
  return [...dirs];
}

function scorePath(path: string, query: string): number {
  const lower = path.toLowerCase();
  const base = posix.basename(lower);
  if (base === query) return 0;
  if (base.startsWith(query)) return 1;
  if (base.includes(query)) return 2;
  if (lower.startsWith(query)) return 3;
  if (lower.includes(query)) return 4;
  // Subsequence match ("cmpsr" → "PromptComposer.tsx")
  let i = 0;
  for (const ch of lower) {
    if (ch === query[i]) i++;
    if (i === query.length) return 5;
  }
  return -1;
}

/**
 * Rank files and folders against a query. Basename matches beat path matches,
 * shallower and shorter paths win ties. An empty query lists top-level entries.
 */
export function rankPaths(
  files: readonly string[],
  dirs: readonly string[],
  query: string,
  limit: number
): AgentFileMatch[] {
  const q = query.trim().toLowerCase();
  const candidates: (AgentFileMatch & { score: number })[] = [];
  const consider = (path: string, isDir: boolean): void => {
    const score = q ? scorePath(path, q) : path.includes('/') ? -1 : isDir ? 0 : 1;
    if (score >= 0) candidates.push({ path, isDir, score });
  };
  for (const d of dirs) consider(d, true);
  for (const f of files) consider(f, false);

  const depth = (p: string): number => p.split('/').length;
  candidates.sort(
    (a, b) =>
      a.score - b.score ||
      depth(a.path) - depth(b.path) ||
      a.path.length - b.path.length ||
      a.path.localeCompare(b.path)
  );
  return candidates.slice(0, limit).map(({ path, isDir }) => ({ path, isDir }));
}

function gitListFiles(cwd: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      '/usr/bin/git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
      { cwd, maxBuffer: 64 * 1024 * 1024, timeout: 10_000 },
      (error, stdout) => {
        resolve(error ? null : stdout.split('\0').filter(Boolean));
      }
    );
  });
}

async function walkFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const queue = [''];
  while (queue.length > 0 && files.length < MAX_WALK_ENTRIES) {
    const rel = queue.shift()!;
    let entries;
    try {
      entries = await readdir(join(root, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!WALK_SKIP.has(entry.name)) queue.push(path);
      } else if (entry.isFile()) {
        files.push(path);
      }
    }
  }
  return files;
}

export class FileSearch {
  private cache = new Map<string, Promise<PathIndex>>();

  async search(cwd: string, query: string, limit = 50): Promise<AgentFileMatch[]> {
    const index = await this.getIndex(cwd);
    return rankPaths(index.files, index.dirs, query, limit);
  }

  private getIndex(cwd: string): Promise<PathIndex> {
    const cached = this.cache.get(cwd);
    if (cached) {
      void cached.then((index) => {
        if (Date.now() - index.loadedAt > CACHE_TTL_MS) this.cache.delete(cwd);
      });
      return cached;
    }
    const loading = (async () => {
      const files = (await gitListFiles(cwd)) ?? (await walkFiles(cwd));
      logger.info(`Indexed ${files.length} files in ${cwd}`);
      return { files, dirs: deriveFolders(files), loadedAt: Date.now() };
    })();
    this.cache.set(cwd, loading);
    loading.catch(() => this.cache.delete(cwd));
    return loading;
  }
}
