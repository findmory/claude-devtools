/**
 * remark plugin: marks file paths in prose for the file viewer.
 *
 * Each path in a text node becomes a link node carrying data-file-path (and
 * data-file-line). The markdown `a` renderer from withFilePathLinks turns it
 * into a FilePathLink, which shows plain text until the file is confirmed
 * viewable. Text already inside links and code is left alone; inline code
 * that is a path is handled by the `code` renderer instead.
 */

import { extractFilePathCandidates } from './filePathLinks';

import type { Link, Parent, PhrasingContent, Root, RootContent, Text } from 'mdast';

/** hast property names (rendered as data-file-path / data-file-line) */
export const FILE_PATH_PROPERTY = 'dataFilePath';
export const FILE_LINE_PROPERTY = 'dataFileLine';

const SKIP_TYPES = new Set(['link', 'linkReference', 'code', 'inlineCode', 'html', 'definition']);

function splitText(node: Text): PhrasingContent[] | null {
  const candidates = extractFilePathCandidates(node.value);
  if (candidates.length === 0) return null;

  const parts: PhrasingContent[] = [];
  let cursor = 0;
  for (const candidate of candidates) {
    if (candidate.start > cursor) {
      parts.push({ type: 'text', value: node.value.slice(cursor, candidate.start) });
    }
    const link: Link = {
      type: 'link',
      url: candidate.path,
      children: [{ type: 'text', value: candidate.raw }],
      data: {
        hProperties: {
          [FILE_PATH_PROPERTY]: candidate.path,
          ...(candidate.line !== undefined ? { [FILE_LINE_PROPERTY]: candidate.line } : {}),
        },
      },
    };
    parts.push(link);
    cursor = candidate.end;
  }
  if (cursor < node.value.length) parts.push({ type: 'text', value: node.value.slice(cursor) });
  return parts;
}

function walk(node: Root | RootContent): void {
  if (!('children' in node) || SKIP_TYPES.has(node.type)) return;
  const parent = node as Parent;
  const next: RootContent[] = [];
  let changed = false;

  for (const child of parent.children) {
    if (child.type === 'text') {
      const parts = splitText(child);
      if (parts) {
        next.push(...parts);
        changed = true;
        continue;
      }
    } else {
      walk(child);
    }
    next.push(child);
  }

  if (changed) parent.children = next;
}

export function remarkFilePathLinks(): (tree: Root) => void {
  return (tree) => {
    walk(tree);
  };
}
