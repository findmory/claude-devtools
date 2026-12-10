import { describe, expect, it } from 'vitest';

import { toAgentCommands } from '../../../../src/main/services/agent/commandCatalog';

describe('toAgentCommands', () => {
  it('hides internal and retired commands, dedupes and sorts', () => {
    const result = toAgentCommands([
      { name: 'model', description: 'Set the AI model', argumentHint: '', builtin: true },
      { name: '__remote-workflow', description: 'internal', argumentHint: '' },
      { name: 'agents', description: '(removed) Ask Claude to manage subagents', argumentHint: '' },
      { name: 'extra-usage', description: 'Renamed to /usage-credits', argumentHint: '' },
      { name: 'workflow-launch-exec', description: 'handoff', argumentHint: '' },
      { name: 'deploy', description: 'Deploy the app', argumentHint: '<env>' },
      { name: 'deploy', description: 'Duplicate', argumentHint: '' },
    ]);
    expect(result).toEqual([
      {
        name: 'deploy',
        description: 'Deploy the app',
        argumentHint: '<env>',
        aliases: undefined,
        builtin: false,
        terminalOnly: false,
      },
      {
        name: 'model',
        description: 'Set the AI model',
        argumentHint: undefined,
        aliases: undefined,
        builtin: true,
        terminalOnly: false,
      },
    ]);
  });

  it('marks /clear as terminal-only', () => {
    const [clear] = toAgentCommands([
      { name: 'clear', description: 'Start a new session', argumentHint: '', builtin: true },
    ]);
    expect(clear.terminalOnly).toBe(true);
  });
});
