/**
 * Watches files open in the file viewer pane.
 *
 * Watches the parent folder and filters by file name. Editors and many tools
 * save by writing a new file and renaming it over the old one, which ends a
 * watch on the file itself after the first save.
 */

import * as fs from 'fs';
import * as path from 'path';

/** Quiet period before a change is reported */
export const FILE_VIEW_DEBOUNCE_MS = 100;

interface WatchEntry {
  watcher: fs.FSWatcher;
  timer: NodeJS.Timeout | null;
}

export class FileViewWatchRegistry {
  private readonly entries = new Map<string, WatchEntry>();
  private nextId = 1;

  /** Starts watching. Returns an id for unwatch, or null when the folder can't be watched. */
  watch(filePath: string, onChange: () => void): string | null {
    const dir = path.dirname(filePath);
    const base = path.basename(filePath);
    const id = `file-view-${this.nextId++}`;

    let watcher: fs.FSWatcher;
    try {
      watcher = fs.watch(dir, (_eventType, filename) => {
        if (filename && filename !== base) return;
        const entry = this.entries.get(id);
        if (!entry) return;
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          entry.timer = null;
          onChange();
        }, FILE_VIEW_DEBOUNCE_MS);
      });
    } catch {
      return null;
    }

    watcher.on('error', () => this.unwatch(id));
    this.entries.set(id, { watcher, timer: null });
    return id;
  }

  unwatch(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.watcher.close();
    this.entries.delete(id);
  }

  unwatchAll(): void {
    for (const id of [...this.entries.keys()]) this.unwatch(id);
  }

  get size(): number {
    return this.entries.size;
  }
}
