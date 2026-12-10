import { describe, expect, it } from 'vitest';

import {
  applyCompletion,
  buildPromptHistory,
  filterCommands,
  findTrigger,
  formatMention,
  isCaretOnFirstLine,
  isCaretOnLastLine,
  stepHistory,
} from '../../../src/renderer/utils/composerInput';

import type { AgentCommand } from '../../../src/shared/types/api';

const cmd = (name: string, description = '', extra: Partial<AgentCommand> = {}): AgentCommand => ({
  name,
  description,
  builtin: false,
  terminalOnly: false,
  ...extra,
});

describe('findTrigger', () => {
  it('opens the command menu only for / at the start of the input', () => {
    expect(findTrigger('/comp', 5)).toEqual({ kind: 'slash', query: 'comp', start: 0, end: 5 });
    expect(findTrigger('/', 1)).toMatchObject({ kind: 'slash', query: '' });
    expect(findTrigger('see /comp', 9)).toBeNull();
    expect(findTrigger('/compact now', 12)).toBeNull();
  });

  it('opens file search for @ at the start or after whitespace', () => {
    expect(findTrigger('look at @src/ma', 15)).toEqual({
      kind: 'mention',
      query: 'src/ma',
      start: 8,
      end: 15,
    });
    expect(findTrigger('@', 1)).toMatchObject({ kind: 'mention', query: '', start: 0 });
    expect(findTrigger('mail me@example', 15)).toBeNull();
    expect(findTrigger('@file done', 10)).toBeNull();
  });

  it('only looks at text before the caret', () => {
    expect(findTrigger('fix @src and more', 8)).toMatchObject({ kind: 'mention', query: 'src' });
  });
});

describe('applyCompletion', () => {
  it('replaces the token and adds a space', () => {
    const trigger = findTrigger('/comp', 5)!;
    expect(applyCompletion('/comp', trigger, '/compact')).toEqual({ text: '/compact ', caret: 9 });
  });

  it('replaces the whole token under the caret and keeps the rest', () => {
    const text = 'read @sr please';
    const trigger = findTrigger(text, 8)!;
    expect(applyCompletion(text, trigger, '@src/main.ts')).toEqual({
      text: 'read @src/main.ts please',
      caret: 18,
    });
  });

  it('leaves the caret after a folder slash for drilling down', () => {
    const trigger = findTrigger('@sr', 3)!;
    expect(applyCompletion('@sr', trigger, '@src/', { trailingSpace: false })).toEqual({
      text: '@src/',
      caret: 5,
    });
  });
});

describe('formatMention', () => {
  it('quotes paths with spaces', () => {
    expect(formatMention('src/a.ts')).toBe('@src/a.ts');
    expect(formatMention('My Docs/a.md')).toBe('@"My Docs/a.md"');
  });
});

describe('filterCommands', () => {
  const commands = [
    cmd('compact', 'Free up context'),
    cmd('context', 'Show current context usage'),
    cmd('usage', 'Show session cost', { aliases: ['cost'] }),
    cmd('code-review', 'Review changes'),
  ];

  it('ranks name prefix, then alias, then substring, then description', () => {
    expect(filterCommands(commands, 'co').map((c) => c.name)).toEqual([
      'compact',
      'context',
      'code-review',
      'usage',
    ]);
    expect(filterCommands(commands, 'review').map((c) => c.name)).toEqual(['code-review']);
    expect(filterCommands(commands, 'cost').map((c) => c.name)).toEqual(['usage']);
  });

  it('returns everything for an empty query', () => {
    expect(filterCommands(commands, '')).toHaveLength(4);
  });
});

describe('prompt history', () => {
  it('drops blanks and repeats in a row', () => {
    expect(buildPromptHistory(['a', ' ', 'b', 'b', 'a'])).toEqual(['a', 'b', 'a']);
  });

  it('steps older and newer, restoring the draft at the end', () => {
    const history = ['one', 'two'];
    const older = stepHistory(history, null, 'older', 'draft');
    expect(older).toEqual({ index: 1, text: 'two' });
    expect(stepHistory(history, 1, 'older', 'draft')).toEqual({ index: 0, text: 'one' });
    expect(stepHistory(history, 0, 'older', 'draft')).toBeNull();
    expect(stepHistory(history, 0, 'newer', 'draft')).toEqual({ index: 1, text: 'two' });
    expect(stepHistory(history, 1, 'newer', 'draft')).toEqual({ index: null, text: 'draft' });
    expect(stepHistory(history, null, 'newer', 'draft')).toBeNull();
    expect(stepHistory([], null, 'older', '')).toBeNull();
  });

  it('knows when the caret is on the first or last line', () => {
    expect(isCaretOnFirstLine('a\nb', 1)).toBe(true);
    expect(isCaretOnFirstLine('a\nb', 3)).toBe(false);
    expect(isCaretOnLastLine('a\nb', 3)).toBe(true);
    expect(isCaretOnLastLine('a\nb', 0)).toBe(false);
  });
});
