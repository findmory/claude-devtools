import { DEFAULT_CODE_FONT_STACK } from '@shared/theme/typography';

import type { ITheme } from '@xterm/xterm';

type Read = (name: string, fallback: string) => string;

type AnsiKey =
  | 'black'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'magenta'
  | 'cyan'
  | 'white'
  | 'brightBlack'
  | 'brightRed'
  | 'brightGreen'
  | 'brightYellow'
  | 'brightBlue'
  | 'brightMagenta'
  | 'brightCyan'
  | 'brightWhite';

// Fallbacks are xterm.js's built-in palette, the one the terminal used before themes
const ANSI: [AnsiKey, string, string][] = [
  ['black', '--ansi-black', '#2e3436'],
  ['red', '--ansi-red', '#cc0000'],
  ['green', '--ansi-green', '#4e9a06'],
  ['yellow', '--ansi-yellow', '#c4a000'],
  ['blue', '--ansi-blue', '#3465a4'],
  ['magenta', '--ansi-magenta', '#75507b'],
  ['cyan', '--ansi-cyan', '#06989a'],
  ['white', '--ansi-white', '#d3d7cf'],
  ['brightBlack', '--ansi-bright-black', '#555753'],
  ['brightRed', '--ansi-bright-red', '#ef2929'],
  ['brightGreen', '--ansi-bright-green', '#8ae234'],
  ['brightYellow', '--ansi-bright-yellow', '#fce94f'],
  ['brightBlue', '--ansi-bright-blue', '#729fcf'],
  ['brightMagenta', '--ansi-bright-magenta', '#ad7fa8'],
  ['brightCyan', '--ansi-bright-cyan', '#34e2e2'],
  ['brightWhite', '--ansi-bright-white', '#eeeeec'],
];
export function buildXtermTheme(read: Read): ITheme {
  const background = read('--color-surface-sidebar', '#0f0f11');
  const foreground = read('--color-text', '#fafafa');
  const theme: ITheme = {
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: read('--color-border-emphasis', 'rgba(255, 255, 255, 0.2)'),
  };
  for (const [key, name, fallback] of ANSI) {
    theme[key] = read(name, fallback);
  }
  return theme;
}

/** Read from the terminal's own element so region overrides (Plan 4) apply. */
export function readXtermTheme(el: Element): ITheme {
  const style = getComputedStyle(el);
  return buildXtermTheme((name, fallback) => style.getPropertyValue(name).trim() || fallback);
}

/** The code font from the element's --font-code (Settings → Appearance), else the default stack */
export function readXtermFont(el: Element): string {
  return getComputedStyle(el).getPropertyValue('--font-code').trim() || DEFAULT_CODE_FONT_STACK;
}
