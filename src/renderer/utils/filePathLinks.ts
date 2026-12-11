/**
 * Finds file paths in Claude's prose so they can link to the file viewer pane.
 *
 * Pure string logic. Whether a path is really viewable is decided later by
 * the main process, so false positives here only cost one cheap check.
 */

export interface FilePathCandidate {
  /** Text as written, including any :LINE or :LINE:COL suffix */
  raw: string;
  /** The path without the line suffix */
  path: string;
  line?: number;
  column?: number;
  /** Offset of raw in the source text */
  start: number;
  end: number;
}

interface ParseOptions {
  /** Allow a relative path with no folder, like `spec.md` (markdown link hrefs) */
  allowBareFileName?: boolean;
}

const LEADING_PUNCTUATION = /^[([{<"'`]+/;
const TRAILING_PUNCTUATION = new Set([
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  ')',
  ']',
  '}',
  '>',
  '"',
  "'",
  '`',
]);
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const DIGITS = /^\d+$/;
const SEGMENT_CHARS = /^[\w.@%+-]+$/;
const FILE_EXTENSION = /\.[A-Za-z0-9]{1,10}$/;

type Parsed = Pick<FilePathCandidate, 'path' | 'line' | 'column'>;

function stripTrailingPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING_PUNCTUATION.has(text[end - 1])) end--;
  return text.slice(0, end);
}

/** Splits `path:LINE` or `path:LINE:COL` into its parts; other tokens come back whole */
function splitLineSuffix(token: string): Parsed {
  const parts = token.split(':');
  if (parts.length < 2 || !DIGITS.test(parts[parts.length - 1])) return { path: token };

  const hasColumn = parts.length >= 3 && DIGITS.test(parts[parts.length - 2]);
  const pathParts = parts.slice(0, hasColumn ? -2 : -1);
  const path = pathParts.join(':');
  if (!path) return { path: token };

  const line = Number(parts[parts.length - (hasColumn ? 2 : 1)]);
  const column = hasColumn ? Number(parts[parts.length - 1]) : undefined;
  return { path, line, column };
}

/** True when every `/`-separated segment is non-empty and uses path characters */
function hasPathSegments(segments: string): boolean {
  return segments.split('/').every((segment) => SEGMENT_CHARS.test(segment));
}

function classify(token: string, options: ParseOptions = {}): Parsed | null {
  const { path, line, column } = splitLineSuffix(token);

  if (URL_SCHEME.test(path)) return null;

  if (path.startsWith('/') || path.startsWith('~/')) {
    const isHome = path.startsWith('~/');
    const body = path.slice(isHome ? 2 : 1);
    if (!hasPathSegments(body)) return null;
    const segments = body.split('/').length;
    if (!isHome && segments < 2 && !FILE_EXTENSION.test(path)) return null;
    return { path, line, column };
  }

  // A relative path needs a folder; a bare file name only when allowed
  if (!options.allowBareFileName && !path.includes('/')) return null;
  if (!hasPathSegments(path) || !FILE_EXTENSION.test(path)) return null;
  return { path, line, column };
}

/** Every path-like token in a run of prose, in order */
export function extractFilePathCandidates(text: string): FilePathCandidate[] {
  const results: FilePathCandidate[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    const token = match[0];
    const lead = LEADING_PUNCTUATION.exec(token)?.[0].length ?? 0;
    const body = stripTrailingPunctuation(token.slice(lead));
    if (!body) continue;
    const parsed = classify(body);
    if (!parsed) continue;
    const start = (match.index ?? 0) + lead;
    results.push({ raw: body, ...parsed, start, end: start + body.length });
  }
  return results;
}

/** The candidate when the whole text is one path (inline code, link hrefs), else null */
export function parseWholePathCandidate(
  text: string,
  options: ParseOptions = {}
): FilePathCandidate | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const parsed = classify(trimmed, options);
  return parsed ? { raw: trimmed, ...parsed, start: 0, end: trimmed.length } : null;
}

function joinPath(base: string, relative: string): string {
  let root = base;
  while (root.endsWith('/')) root = root.slice(0, -1);
  const parts = root.split('/');
  for (const segment of relative.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length > 1) parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts.join('/') || '/';
}

/**
 * Absolute and ~ paths are kept (main expands ~). Relative paths join the
 * session folder. Returns null for a relative path with no folder.
 */
export function resolveCandidatePath(candidatePath: string, cwd: string | null): string | null {
  if (candidatePath.startsWith('/') || candidatePath.startsWith('~/')) return candidatePath;
  if (!cwd) return null;
  return joinPath(cwd, candidatePath);
}
