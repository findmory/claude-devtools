/**
 * File viewer reads.
 *
 * Decides whether a path Claude mentioned can be shown in the right pane's
 * File section, and reads it as text. Plain fs logic with no Electron, so it
 * can be tested with real temp files. IPC handlers in ipc/utility.ts wrap it.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { validateFilePath } from './pathValidation';

import type {
  FileReadFailure,
  FileViewability,
  FileViewKind,
  ReadTextFileResult,
} from '@shared/types/api';

/** Largest file the viewer shows (2 MB) */
export const MAX_VIEWABLE_BYTES = 2 * 1024 * 1024;

/** Bytes read to sniff for binary content */
const SNIFF_BYTES = 8192;

/** Most paths answered by one check call */
const MAX_PATHS_PER_CHECK = 200;

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdx']);

/** Never shown, whatever the bytes look like (images, archives, media, binaries) */
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.icns', '.tif', '.tiff', '.heic',
  '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar', '.dmg', '.iso',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.class', '.jar', '.wasm', '.node', '.pyc',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.mp4', '.mov', '.avi', '.mkv', '.wav', '.flac', '.ogg', '.webm',
  '.sqlite', '.db',
]);

const NOT_VIEWABLE: FileViewability = { viewable: false };

type Inspection =
  | { ok: true; safePath: string; size: number; mtimeMs: number; kind: FileViewKind }
  | { ok: false; reason: FileReadFailure };

function kindForPath(filePath: string): FileViewKind {
  return MARKDOWN_EXTENSIONS.has(path.extname(filePath).toLowerCase()) ? 'markdown' : 'text';
}

/**
 * Expands ~ and resolves a relative path against the project root.
 * Returns null when the path cannot be made absolute.
 */
export function resolveViewerPath(filePath: string, projectRoot: string | null): string | null {
  if (!filePath || typeof filePath !== 'string') return null;
  if (filePath === '~' || filePath.startsWith('~/')) {
    return path.join(os.homedir(), filePath.slice(1));
  }
  if (path.isAbsolute(filePath)) return path.resolve(filePath);
  if (!projectRoot) return null;
  return path.resolve(projectRoot, filePath);
}

async function readSample(filePath: string): Promise<Buffer> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(SNIFF_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, SNIFF_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function inspect(filePath: string, projectRoot: string | null): Promise<Inspection> {
  const absolute = resolveViewerPath(filePath, projectRoot);
  if (!absolute) return { ok: false, reason: 'denied' };

  const validation = validateFilePath(absolute, projectRoot);
  if (!validation.valid || !validation.normalizedPath) return { ok: false, reason: 'denied' };
  const safePath = validation.normalizedPath;

  let stats: fs.Stats;
  try {
    stats = await fs.promises.stat(safePath);
  } catch {
    return { ok: false, reason: 'missing' };
  }
  if (!stats.isFile()) return { ok: false, reason: 'denied' };
  if (stats.size > MAX_VIEWABLE_BYTES) return { ok: false, reason: 'too-large' };
  if (BINARY_EXTENSIONS.has(path.extname(safePath).toLowerCase())) {
    return { ok: false, reason: 'binary' };
  }
  // A NUL byte in the first 8 KB means binary
  if ((await readSample(safePath)).includes(0)) return { ok: false, reason: 'binary' };

  return { ok: true, safePath, size: stats.size, mtimeMs: stats.mtimeMs, kind: kindForPath(safePath) };
}

/** Whether one path can be shown in the file viewer */
export async function checkViewable(
  filePath: string,
  projectRoot: string | null
): Promise<FileViewability> {
  try {
    const result = await inspect(filePath, projectRoot);
    return result.ok
      ? { viewable: true, resolvedPath: result.safePath, kind: result.kind }
      : NOT_VIEWABLE;
  } catch {
    return NOT_VIEWABLE;
  }
}

/** Answers many paths at once, keyed by the path as given */
export async function checkViewableMany(
  paths: string[],
  projectRoot: string | null
): Promise<Record<string, FileViewability>> {
  const unique = [...new Set(paths)].slice(0, MAX_PATHS_PER_CHECK);
  const entries = await Promise.all(
    unique.map(async (p) => [p, await checkViewable(p, projectRoot)] as const)
  );
  return Object.fromEntries(entries);
}

/** Reads a viewable file as UTF-8 text */
export async function readTextFile(
  filePath: string,
  projectRoot: string | null
): Promise<ReadTextFileResult> {
  try {
    const result = await inspect(filePath, projectRoot);
    if (!result.ok) return result;
    const content = await fs.promises.readFile(result.safePath, 'utf8');
    return { ok: true, content, kind: result.kind, size: result.size, mtimeMs: result.mtimeMs };
  } catch {
    return { ok: false, reason: 'missing' };
  }
}
