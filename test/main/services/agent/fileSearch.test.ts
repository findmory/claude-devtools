import { describe, expect, it } from 'vitest';

import { deriveFolders, rankPaths } from '../../../../src/main/services/agent/fileSearch';

const files = [
  'README.md',
  'package.json',
  'src/main/index.ts',
  'src/renderer/components/chat/PromptComposer.tsx',
  'src/renderer/components/chat/ComposerMenu.tsx',
  'test/renderer/utils/composerInput.test.ts',
];

describe('deriveFolders', () => {
  it('lists every parent folder once', () => {
    expect(deriveFolders(['a/b/c.ts', 'a/d.ts', 'e.ts']).sort((a, b) => a.localeCompare(b))).toEqual(['a', 'a/b']);
  });
});

describe('rankPaths', () => {
  const dirs = deriveFolders(files);

  it('lists top-level entries, folders first, for an empty query', () => {
    expect(rankPaths(files, dirs, '', 10)).toEqual([
      { path: 'src', isDir: true },
      { path: 'test', isDir: true },
      { path: 'README.md', isDir: false },
      { path: 'package.json', isDir: false },
    ]);
  });

  it('prefers basename prefix matches over deeper path matches', () => {
    const paths = rankPaths(files, dirs, 'composer', 10).map((m) => m.path);
    // Name starts with the query (shallower first), then name contains it
    expect(paths).toEqual([
      'test/renderer/utils/composerInput.test.ts',
      'src/renderer/components/chat/ComposerMenu.tsx',
      'src/renderer/components/chat/PromptComposer.tsx',
    ]);
  });

  it('matches folders by path and supports subsequence queries', () => {
    expect(rankPaths(files, dirs, 'src/rend', 3)[0]).toEqual({ path: 'src/renderer', isDir: true });
    expect(rankPaths(files, dirs, 'pmtcmp', 5).map((m) => m.path)).toEqual([
      'src/renderer/components/chat/PromptComposer.tsx',
    ]);
  });

  it('respects the limit', () => {
    expect(rankPaths(files, dirs, 's', 2)).toHaveLength(2);
  });
});
