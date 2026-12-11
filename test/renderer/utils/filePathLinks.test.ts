import { describe, expect, it } from 'vitest';

import {
  extractFilePathCandidates,
  parseWholePathCandidate,
  resolveCandidatePath,
} from '../../../src/renderer/utils/filePathLinks';

const paths = (text: string): string[] => extractFilePathCandidates(text).map((c) => c.path);

describe('extractFilePathCandidates', () => {
  it('finds the scratchpad path in prose and drops the sentence period', () => {
    const text =
      "The draft rewrite of #3998 is in /private/tmp/claude-501/s/999746773624/scratchpad/epic-3998-rewrite.md. I haven't posted it.";
    const [candidate] = extractFilePathCandidates(text);
    expect(candidate.path).toBe(
      '/private/tmp/claude-501/s/999746773624/scratchpad/epic-3998-rewrite.md'
    );
    expect(text.slice(candidate.start, candidate.end)).toBe(candidate.raw);
  });

  it('finds home and relative paths', () => {
    expect(paths('see ~/notes/todo.md and docs/x.md')).toEqual(['~/notes/todo.md', 'docs/x.md']);
  });

  it('skips slash words that are not files', () => {
    expect(paths('run /clear, use and/or, on 12/11/2026')).toEqual([]);
  });

  it('keeps :line and :line:col as the target', () => {
    const [a, b] = extractFilePathCandidates('at src/foo.ts:42 and src/bar.ts:7:3.');
    expect(a).toMatchObject({ path: 'src/foo.ts', line: 42, raw: 'src/foo.ts:42' });
    expect(b).toMatchObject({ path: 'src/bar.ts', line: 7, column: 3, raw: 'src/bar.ts:7:3' });
  });

  it('drops surrounding punctuation', () => {
    const text = '(see src/a.ts), "docs/b.md"; [c/d.md]';
    const found = extractFilePathCandidates(text);
    expect(found.map((c) => c.raw)).toEqual(['src/a.ts', 'docs/b.md', 'c/d.md']);
    for (const c of found) expect(text.slice(c.start, c.end)).toBe(c.raw);
  });

  it('never matches URLs', () => {
    expect(
      paths('https://example.com/a/b.md file:///tmp/claude-1/x.md mailto:a@b.co http://x.io:8080')
    ).toEqual([]);
  });

  it('does not join a path across a space', () => {
    expect(paths('open /Users/me/My Docs/x.md now')).not.toContain('/Users/me/My Docs/x.md');
  });
});

describe('parseWholePathCandidate', () => {
  it('accepts text that is entirely a path', () => {
    expect(parseWholePathCandidate('src/foo.ts:10')).toMatchObject({
      path: 'src/foo.ts',
      line: 10,
    });
  });

  it('refuses commands, URLs and bare names by default', () => {
    expect(parseWholePathCandidate('npm run build')).toBeNull();
    expect(parseWholePathCandidate('https://x.com/a.md')).toBeNull();
    expect(parseWholePathCandidate('spec.md')).toBeNull();
  });

  it('accepts a bare file name when allowed', () => {
    expect(parseWholePathCandidate('spec.md', { allowBareFileName: true })).toMatchObject({
      path: 'spec.md',
    });
  });
});

describe('resolveCandidatePath', () => {
  it('keeps absolute and home paths', () => {
    expect(resolveCandidatePath('/a/b.md', '/p')).toBe('/a/b.md');
    expect(resolveCandidatePath('~/b.md', null)).toBe('~/b.md');
  });

  it('joins relative paths to the session folder', () => {
    expect(resolveCandidatePath('docs/x.md', '/p/q')).toBe('/p/q/docs/x.md');
    expect(resolveCandidatePath('./x.md', '/p/q/')).toBe('/p/q/x.md');
    expect(resolveCandidatePath('../x.md', '/p/q')).toBe('/p/x.md');
  });

  it('returns null for a relative path with no folder', () => {
    expect(resolveCandidatePath('docs/x.md', null)).toBeNull();
  });
});
