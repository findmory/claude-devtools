/**
 * SessionRegistry - Tracks which Claude Code sessions are running in processes
 * other than this app.
 *
 * Claude Code writes one `<pid>.json` file per running process to
 * `<claude root>/sessions/` (terminal, IDE and SDK processes alike) and removes
 * it on exit. A session is "running elsewhere" when a live entry exists for it
 * whose process was not spawned by this app. The app must not drive such a
 * session, because two processes appending to one JSONL corrupt the conversation.
 */

import { getClaudeBasePath } from '@main/utils/pathDecoder';
import { createLogger } from '@shared/utils/logger';
import { execFile } from 'child_process';
import { EventEmitter } from 'events';
import { type FSWatcher, promises as fsp, watch } from 'fs';
import { join } from 'path';

const logger = createLogger('Service:SessionRegistry');

const POLL_INTERVAL_MS = 5000;
const DEBOUNCE_MS = 200;

export interface RegistryEntry {
  pid: number;
  sessionId: string;
}

/** Parse one `<pid>.json` registry file. Returns null for anything malformed. */
export function parseRegistryEntry(raw: string): RegistryEntry | null {
  try {
    const data = JSON.parse(raw) as { pid?: unknown; sessionId?: unknown };
    if (typeof data.pid !== 'number' || typeof data.sessionId !== 'string') return null;
    return { pid: data.pid, sessionId: data.sessionId };
  } catch {
    return null;
  }
}

/**
 * Session IDs that are running in a live process not spawned by this app.
 *
 * @param entries - parsed registry entries
 * @param isAlive - whether a pid is a running process
 * @param parentPids - pid → parent pid for the live entries
 * @param appPid - this app's main process pid (parent of the app's own CLI processes)
 */
export function computeExternalSessionIds(
  entries: RegistryEntry[],
  isAlive: (pid: number) => boolean,
  parentPids: Map<number, number>,
  appPid: number
): Set<string> {
  const external = new Set<string>();
  for (const entry of entries) {
    if (!isAlive(entry.pid)) continue;
    if (parentPids.get(entry.pid) === appPid) continue;
    external.add(entry.sessionId);
  }
  return external;
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function readParentPids(pids: number[]): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  if (pids.length === 0 || process.platform === 'win32') return Promise.resolve(result);
  return new Promise((resolve) => {
    execFile('/bin/ps', ['-o', 'pid=,ppid=', '-p', pids.join(',')], (_error, stdout) => {
      for (const line of String(stdout ?? '').split('\n')) {
        const [pid, ppid] = line.trim().split(/\s+/).map(Number);
        if (Number.isFinite(pid) && Number.isFinite(ppid)) result.set(pid, ppid);
      }
      resolve(result);
    });
  });
}

export interface SessionRegistryEvents {
  /** Fired with the full set whenever it changes */
  change: [Set<string>];
}

export class SessionRegistry extends EventEmitter<SessionRegistryEvents> {
  private external = new Set<string>();
  private watcher: FSWatcher | null = null;
  private watchedDir: string | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private scanning: Promise<void> | null = null;

  start(): void {
    if (this.pollTimer) return;
    void this.scan();
    this.pollTimer = setInterval(() => void this.scan(), POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.watcher?.close();
    this.pollTimer = null;
    this.debounceTimer = null;
    this.watcher = null;
    this.watchedDir = null;
  }

  isRunningElsewhere(sessionId: string): boolean {
    return this.external.has(sessionId);
  }

  /** Re-read the registry now (e.g. right before starting a runner). */
  async refresh(): Promise<void> {
    await this.scan();
  }

  private getDir(): string {
    return join(getClaudeBasePath(), 'sessions');
  }

  private ensureWatcher(dir: string): void {
    if (this.watchedDir === dir && this.watcher) return;
    this.watcher?.close();
    this.watcher = null;
    this.watchedDir = dir;
    try {
      this.watcher = watch(dir, () => {
        if (this.debounceTimer) clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => void this.scan(), DEBOUNCE_MS);
      });
      this.watcher.on('error', () => {
        this.watcher?.close();
        this.watcher = null;
      });
    } catch {
      // Directory may not exist yet; polling covers it.
    }
  }

  private scan(): Promise<void> {
    this.scanning ??= this.doScan().finally(() => {
      this.scanning = null;
    });
    return this.scanning;
  }

  private async doScan(): Promise<void> {
    const dir = this.getDir();
    this.ensureWatcher(dir);

    let entries: RegistryEntry[] = [];
    try {
      const files = (await fsp.readdir(dir)).filter((f) => f.endsWith('.json'));
      const parsed = await Promise.all(
        files.map(async (f) => parseRegistryEntry(await fsp.readFile(join(dir, f), 'utf8')))
      );
      entries = parsed.filter((e): e is RegistryEntry => e !== null);
    } catch {
      entries = [];
    }

    const live = entries.filter((e) => isPidAlive(e.pid));
    const parents = await readParentPids(live.map((e) => e.pid));
    const next = computeExternalSessionIds(live, () => true, parents, process.pid);

    if (!setsEqual(next, this.external)) {
      this.external = next;
      logger.info(`Sessions running in other processes: ${next.size}`);
      this.emit('change', next);
    }
  }
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}
