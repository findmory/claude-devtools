import { describe, expect, it } from 'vitest';

import {
  actionMessage,
  buildThemeOptions,
  capMessages,
  describeImportResult,
  missingThemeNote,
  readDroppedThemeFile,
  MAX_THEME_IMPORT_BYTES,
  MAX_THEME_MESSAGE_CHARS,
  MAX_THEME_MESSAGES,
  themeFileProblems,
} from '../../../src/renderer/utils/themeOptions';

import type { ThemeListEntry } from '../../../src/shared/theme/types';

const LIST: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416'] },
  {
    id: 'mine',
    name: 'Mine',
    builtIn: false,
    swatches: ['#101010'],
    errors: ['roles.x: unknown role ignored'],
  },
  {
    id: 'broken',
    name: 'broken.json',
    builtIn: false,
    swatches: [],
    errors: ['Could not read file: not valid JSON'],
  },
];

describe('buildThemeOptions', () => {
  it('lists usable themes in order and leaves out files that failed to load', () => {
    expect(buildThemeOptions(LIST)).toEqual([
      { value: 'default-dark', label: 'Default Dark' },
      { value: 'mine', label: 'Mine' },
    ]);
  });
});

describe('buildThemeOptions duplicate names', () => {
  it('adds the id to every entry that shares a name', () => {
    const list: ThemeListEntry[] = [
      { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416'] },
      { id: 'dup-a', name: 'Dup', builtIn: false, swatches: ['#111111'] },
      { id: 'dup-b', name: 'Dup', builtIn: false, swatches: ['#222222'] },
    ];
    expect(buildThemeOptions(list)).toEqual([
      { value: 'default-dark', label: 'Default Dark' },
      { value: 'dup-a', label: 'Dup (dup-a)' },
      { value: 'dup-b', label: 'Dup (dup-b)' },
    ]);
  });
});

describe('themeFileProblems', () => {
  it('collects every entry with errors', () => {
    expect(themeFileProblems(LIST)).toEqual([
      { id: 'mine', name: 'Mine', errors: ['roles.x: unknown role ignored'] },
      { id: 'broken', name: 'broken.json', errors: ['Could not read file: not valid JSON'] },
    ]);
  });

  it('caps the errors shown for one file', () => {
    const many = Array.from({ length: 10000 }, (_, i) => `roles.r${i}: unknown role ignored`);
    const [problem] = themeFileProblems([
      { id: 'big', name: 'big.json', builtIn: false, swatches: ['#000'], errors: many },
    ]);
    expect(problem.errors).toHaveLength(MAX_THEME_MESSAGES + 1);
    expect(problem.errors.at(-1)).toBe('+9995 more');
  });
});

describe('describeImportResult', () => {
  const theme = {
    version: 1 as const,
    id: 'x',
    name: 'X',
    palette: { background: '#000', foreground: '#fff' },
  };

  it('describes a VS Code import with stats and warnings', () => {
    expect(
      describeImportResult({
        ok: true,
        theme,
        format: 'vscode',
        warnings: ['include "a" is not followed, so colors it would add are missing'],
        stats: { usedKeys: 12, unmappedCount: 300 },
      })
    ).toEqual({
      kind: 'success',
      title: 'Imported "X"',
      details: [
        'Used 12 VS Code colors. 300 had no match.',
        'include "a" is not followed, so colors it would add are missing',
      ],
    });
  });

  it('describes a failure with errors first', () => {
    expect(
      describeImportResult({ ok: false, errors: ['Not a theme file.'], warnings: ['w'] })
    ).toEqual({ kind: 'error', title: 'Import failed', details: ['Not a theme file.', 'w'] });
  });

  it('caps the details shown for an import with many warnings', () => {
    const warnings = Array.from({ length: 20 }, (_, i) => `w${i}`);
    const result = describeImportResult({ ok: false, errors: ['e'], warnings });
    expect(result.details).toEqual(['e', 'w0', 'w1', 'w2', 'w3', '+16 more']);
  });
});

describe('capMessages', () => {
  it('keeps short lists as they are', () => {
    expect(capMessages(['a', 'b'])).toEqual(['a', 'b']);
    expect(capMessages([])).toEqual([]);
  });

  it('keeps the first 5 and counts the rest', () => {
    const seven = ['1', '2', '3', '4', '5', '6', '7'];
    expect(capMessages(seven)).toEqual(['1', '2', '3', '4', '5', '+2 more']);
  });

  it('does not add a count at exactly 5 messages', () => {
    expect(capMessages(['1', '2', '3', '4', '5'])).toHaveLength(5);
  });

  it('truncates a long message to 200 chars plus an ellipsis', () => {
    const [out] = capMessages(['x'.repeat(300)]);
    expect(out).toBe(`${'x'.repeat(MAX_THEME_MESSAGE_CHARS)}…`);
  });

  it('leaves a message of exactly 200 chars alone', () => {
    const exact = 'y'.repeat(200);
    expect(capMessages([exact])).toEqual([exact]);
  });
});

describe('missingThemeNote', () => {
  it('explains a deleted custom theme', () => {
    expect(missingThemeNote('gone', LIST)).toBe(
      'Theme file "gone.json" not found. Using Default Dark.'
    );
  });

  it('is null for a built-in id', () => {
    expect(missingThemeNote('default-dark', LIST)).toBeNull();
  });

  it('is null for a listed id, even a broken one', () => {
    expect(missingThemeNote('mine', LIST)).toBeNull();
    expect(missingThemeNote('broken', LIST)).toBeNull();
  });
});

describe('readDroppedThemeFile', () => {
  it('reads small files and refuses big ones', async () => {
    expect(await readDroppedThemeFile({ size: 10, text: () => Promise.resolve('{}') })).toEqual({
      text: '{}',
    });
    expect(
      await readDroppedThemeFile({
        size: MAX_THEME_IMPORT_BYTES + 1,
        text: () => Promise.resolve(''),
      })
    ).toEqual({ error: 'File is larger than 2 MB' });
    expect(
      await readDroppedThemeFile({ size: 1, text: () => Promise.reject(new Error('gone')) })
    ).toEqual({ error: 'Could not read file: gone' });
  });
});

describe('actionMessage', () => {
  it('words successes and failures', () => {
    expect(actionMessage({ ok: true, data: null }, 'Deleted', 'Delete failed')).toEqual({
      kind: 'success',
      title: 'Deleted',
      details: [],
    });
    expect(actionMessage({ ok: false, error: 'nope' }, 'Deleted', 'Delete failed')).toEqual({
      kind: 'error',
      title: 'Delete failed',
      details: ['nope'],
    });
  });
});
