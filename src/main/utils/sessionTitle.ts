/**
 * Renames a Claude Code session the way `/rename` does: by appending a
 * custom-title line to the session's JSONL file. The last such line wins,
 * so `claude --resume` and the app show the same name.
 */

import { promises as fs } from 'fs';

export const MAX_SESSION_TITLE_LENGTH = 200;

/** Trimmed, single-line title, or null when nothing usable is left. */
export function normalizeSessionTitle(title: unknown): string | null {
  if (typeof title !== 'string') return null;
  const clean = title.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > MAX_SESSION_TITLE_LENGTH) return null;
  return clean;
}

export async function appendSessionTitle(
  filePath: string,
  sessionId: string,
  title: string
): Promise<void> {
  // Never glue our line onto a last line that lacks its newline
  let prefix = '';
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size > 0) {
      const last = Buffer.alloc(1);
      await handle.read(last, 0, 1, size - 1);
      if (last[0] !== 0x0a) prefix = '\n';
    }
  } finally {
    await handle.close();
  }
  // Append mode writes at the end even if Claude Code appended in the meantime
  const line = JSON.stringify({ type: 'custom-title', customTitle: title, sessionId });
  await fs.appendFile(filePath, `${prefix}${line}\n`, 'utf8');
}
