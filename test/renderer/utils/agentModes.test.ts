import { describe, expect, it } from 'vitest';

import {
  activeModelValue,
  modelLabel,
  nextPermissionMode,
} from '../../../src/renderer/utils/agentModes';

describe('nextPermissionMode', () => {
  it('cycles like the CLI and wraps around', () => {
    expect(nextPermissionMode('default')).toBe('acceptEdits');
    expect(nextPermissionMode('acceptEdits')).toBe('plan');
    expect(nextPermissionMode('plan')).toBe('auto');
    expect(nextPermissionMode('auto')).toBe('default');
  });

  it('skips modes the CLI refused and leaves modes outside the cycle', () => {
    expect(nextPermissionMode('plan', new Set(['auto']))).toBe('default');
    expect(nextPermissionMode('bypassPermissions')).toBe('default');
  });
});

describe('modelLabel', () => {
  it('uses the picker name when known, otherwise a readable ID', () => {
    expect(
      modelLabel('claude-opus-5-5', [
        { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus', description: '' },
      ])
    ).toBe('Opus');
    expect(modelLabel('claude-sonnet-5-5')).toBe('Sonnet 5.5');
    expect(modelLabel('claude-haiku-4-5-20251001')).toBe('Haiku 4.5');
    expect(modelLabel(undefined)).toBe('Default model');
    expect(modelLabel('opus')).toBe('opus');
  });
});

describe('activeModelValue', () => {
  const models = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default', description: '' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', description: '' },
  ];

  it('marks one entry even when aliases resolve to the same model', () => {
    expect(activeModelValue('opus', models)).toBe('opus');
    expect(activeModelValue('claude-opus-5-5', models)).toBe('default');
    expect(activeModelValue(undefined, models)).toBe('default');
  });
});
