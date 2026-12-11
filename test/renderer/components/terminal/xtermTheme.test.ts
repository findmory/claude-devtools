import { describe, expect, it } from 'vitest';

import { buildXtermTheme } from '../../../../src/renderer/components/terminal/xtermTheme';

describe('buildXtermTheme', () => {
  it('reads base colors and all 16 ANSI colors', () => {
    const values = new Map<string, string>([
      ['--color-surface-sidebar', '#111111'],
      ['--color-text', '#eeeeee'],
      ['--ansi-red', '#ff5555'],
      ['--ansi-bright-white', '#ffffff'],
    ]);
    const theme = buildXtermTheme((name, fallback) => values.get(name) ?? fallback);
    expect(theme.background).toBe('#111111');
    expect(theme.foreground).toBe('#eeeeee');
    expect(theme.cursor).toBe('#eeeeee');
    expect(theme.red).toBe('#ff5555');
    expect(theme.brightWhite).toBe('#ffffff');
    expect(theme.black).toBeTruthy();
    expect(theme.brightMagenta).toBeTruthy();
  });
});
