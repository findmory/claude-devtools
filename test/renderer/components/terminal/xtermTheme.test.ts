import { describe, expect, it } from 'vitest';

import {
  buildXtermTheme,
  readXtermFont,
} from '../../../../src/renderer/components/terminal/xtermTheme';
import { DEFAULT_CODE_FONT_STACK } from '../../../../src/shared/theme/typography';

// xterm.js built-in palette: the colors the terminal used before themes
const XTERM_DEFAULTS = {
  black: '#2e3436',
  red: '#cc0000',
  green: '#4e9a06',
  yellow: '#c4a000',
  blue: '#3465a4',
  magenta: '#75507b',
  cyan: '#06989a',
  white: '#d3d7cf',
  brightBlack: '#555753',
  brightRed: '#ef2929',
  brightGreen: '#8ae234',
  brightYellow: '#fce94f',
  brightBlue: '#729fcf',
  brightMagenta: '#ad7fa8',
  brightCyan: '#34e2e2',
  brightWhite: '#eeeeec',
};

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
    expect(theme.black).toBe('#2e3436');
    expect(theme.brightMagenta).toBe('#ad7fa8');
  });

  it('falls back to the xterm defaults when no variable is set', () => {
    const theme = buildXtermTheme((_name, fallback) => fallback);
    expect(theme).toMatchObject(XTERM_DEFAULTS);
  });
});

describe('readXtermFont', () => {
  it('reads --font-code from the element, else the default stack', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    expect(readXtermFont(el)).toBe(DEFAULT_CODE_FONT_STACK);
    el.style.setProperty('--font-code', "'Fira Code', monospace");
    expect(readXtermFont(el)).toBe("'Fira Code', monospace");
    el.remove();
  });
});
