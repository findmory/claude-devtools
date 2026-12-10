import { describe, expect, it } from 'vitest';

import {
  buildPermissionRequest,
  describeSuggestions,
  toPermissionResult,
} from '../../../../src/main/services/agent/permissionRequests';

const IDS = { requestId: 'r1', sessionId: 's1' };

describe('describeSuggestions', () => {
  it('names rules and where they are saved', () => {
    expect(
      describeSuggestions([
        {
          type: 'addRules',
          rules: [{ toolName: 'WebFetch', ruleContent: 'domain:example.com' }],
          behavior: 'allow',
          destination: 'userSettings',
        },
      ])
    ).toBe('Always allow WebFetch(domain:example.com) everywhere');
  });

  it('describes a mode switch the way the CLI offers it for edits', () => {
    expect(
      describeSuggestions([{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }])
    ).toBe('Yes, accept all edits for this session');
  });

  it('offers nothing without suggestions', () => {
    expect(describeSuggestions(undefined)).toBeUndefined();
    expect(describeSuggestions([])).toBeUndefined();
  });
});

describe('buildPermissionRequest', () => {
  const suggestions = [
    { type: 'setMode' as const, mode: 'acceptEdits' as const, destination: 'session' as const },
  ];

  it('hides "Always allow" when the CLI suppresses it and passes defaultToNo', () => {
    const request = buildPermissionRequest(
      IDS,
      'Bash',
      { command: 'rm -rf /' },
      {
        suggestions,
        suppressAlwaysAllowRule: true,
        defaultToNo: true,
      }
    );
    expect(request).toMatchObject({ kind: 'tool', defaultToNo: true, detail: 'rm -rf /' });
    expect(request.kind === 'tool' && request.alwaysAllowLabel).toBeUndefined();
  });

  it('falls back to a tool prompt for a malformed question', () => {
    expect(buildPermissionRequest(IDS, 'AskUserQuestion', { questions: 'x' }, {}).kind).toBe(
      'tool'
    );
  });
});

describe('toPermissionResult', () => {
  it('never saves a rule the request did not offer', () => {
    const request = buildPermissionRequest(IDS, 'Bash', { command: 'ls' }, {});
    expect(
      toPermissionResult(request, { type: 'allow', always: true }, { command: 'ls' }, undefined)
    ).toEqual({ behavior: 'allow', updatedInput: { command: 'ls' } });
  });

  it('refuses an empty answer', () => {
    const request = buildPermissionRequest(
      IDS,
      'AskUserQuestion',
      { questions: [{ question: 'Q?', header: 'h', multiSelect: false, options: [] }] },
      {}
    );
    expect(() =>
      toPermissionResult(request, { type: 'answer', answers: { 'Q?': ' ' } }, {}, undefined)
    ).toThrow(/at least one/);
  });

  it('keeps planning with the note', () => {
    const request = buildPermissionRequest(IDS, 'ExitPlanMode', { plan: 'p' }, {});
    expect(
      toPermissionResult(request, { type: 'deny', message: 'add tests' }, {}, undefined)
    ).toMatchObject({
      behavior: 'deny',
      interrupt: false,
      message: expect.stringContaining('add tests'),
    });
  });
});
