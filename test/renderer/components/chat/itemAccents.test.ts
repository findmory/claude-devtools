import { describe, expect, it } from 'vitest';

import { getToolAccent } from '@renderer/components/chat/items/baseItemHelpers';
import {
  highlightLine,
  normalizeLanguage,
} from '@renderer/components/chat/viewers/syntaxHighlighter';

describe('getToolAccent', () => {
  it.each([
    ['Bash', 'bash'],
    ['Read', 'file'],
    ['Edit', 'file'],
    ['Write', 'file'],
    ['Grep', 'search'],
    ['Glob', 'search'],
    ['WebFetch', 'web'],
    ['Task', 'agent'],
    ['Agent', 'agent'],
    ['Skill', 'skill'],
    ['TodoWrite', 'task'],
    ['mcp__github__create_issue', 'mcp'],
    ['SomethingNew', 'other'],
  ])('%s -> %s', (tool, kind) => {
    expect(getToolAccent(tool).kind).toBe(kind);
  });

  it('uses theme variables for colors', () => {
    expect(getToolAccent('Bash').color).toBe('var(--item-accent-bash)');
    expect(getToolAccent('Unknown').color).toBe('var(--tool-item-muted)');
  });

  it('gives file-changing tools a different icon than Read', () => {
    expect(getToolAccent('Edit').icon).not.toBe(getToolAccent('Read').icon);
    expect(getToolAccent('Write').icon).toBe(getToolAccent('Edit').icon);
  });
});

describe('normalizeLanguage', () => {
  it.each([
    ['ts', 'typescript'],
    ['TS', 'typescript'],
    ['js', 'javascript'],
    ['sh', 'bash'],
    ['zsh', 'bash'],
    ['py', 'python'],
    ['rs', 'rust'],
    ['typescript', 'typescript'],
    ['tsx', 'tsx'],
    ['', ''],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeLanguage(input)).toBe(expected);
  });

  it('highlights fences named with short aliases', () => {
    expect(highlightLine('const x = 1;', 'ts').length).toBeGreaterThan(1);
    expect(highlightLine('const x = 1;', 'text')).toEqual(['const x = 1;']);
  });
});
