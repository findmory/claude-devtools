import { describe, expect, it } from 'vitest';

import {
  getFallbackClaudePaths,
  parseShellLookupOutput,
} from '../../../../src/main/services/agent/claudeBinary';

describe('parseShellLookupOutput', () => {
  it('returns the path from clean output', () => {
    expect(parseShellLookupOutput('/Users/me/.local/bin/claude\n')).toBe(
      '/Users/me/.local/bin/claude'
    );
  });

  it('ignores shell startup noise and takes the last absolute path', () => {
    const output = 'Using Node \u001b[36mv20.20.2\u001b[0m\nwelcome!\n/opt/homebrew/bin/claude\n';
    expect(parseShellLookupOutput(output)).toBe('/opt/homebrew/bin/claude');
  });

  it('returns null when nothing looks like a path', () => {
    expect(parseShellLookupOutput('claude not found\n')).toBeNull();
    expect(parseShellLookupOutput('')).toBeNull();
  });
});

describe('getFallbackClaudePaths', () => {
  it('checks the native installer location first', () => {
    expect(getFallbackClaudePaths('/home/u')[0]).toBe('/home/u/.local/bin/claude');
  });
});
