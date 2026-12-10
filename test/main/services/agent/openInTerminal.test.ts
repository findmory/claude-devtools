import { describe, expect, it } from 'vitest';

import {
  buildTerminalScript,
  shellQuote,
} from '../../../../src/main/services/agent/openInTerminal';

describe('shellQuote', () => {
  it('wraps in single quotes and escapes embedded quotes', () => {
    expect(shellQuote('plain')).toBe("'plain'");
    expect(shellQuote("it's $HOME")).toBe("'it'\\''s $HOME'");
  });
});

describe('buildTerminalScript', () => {
  it('resumes the session in its folder with the installed binary', () => {
    const script = buildTerminalScript({
      cwd: '/Users/me/my project',
      sessionId: 'abc',
      executable: '/Users/me/.local/bin/claude',
      prompt: '/config',
    });
    expect(script).toContain("cd '/Users/me/my project' || exit 1");
    expect(script).toContain("exec '/Users/me/.local/bin/claude' --resume 'abc' '/config'");
    expect(script).toContain('rm -f -- "$0"');
  });

  it('falls back to claude on PATH without a prompt', () => {
    expect(buildTerminalScript({ cwd: '/w', sessionId: 'abc' })).toContain(
      "exec claude --resume 'abc'\n"
    );
  });
});
