import type { ITheme } from '@xterm/xterm';

type Read = (name: string, fallback: string) => string;

const ANSI: [keyof ITheme, string, string][] = [
  ['black', '--ansi-black', '#000000'],
  ['red', '--ansi-red', '#cd3131'],
  ['green', '--ansi-green', '#0dbc79'],
  ['yellow', '--ansi-yellow', '#e5e510'],
  ['blue', '--ansi-blue', '#2472c8'],
  ['magenta', '--ansi-magenta', '#bc3fbc'],
  ['cyan', '--ansi-cyan', '#11a8cd'],
  ['white', '--ansi-white', '#e5e5e5'],
  ['brightBlack', '--ansi-bright-black', '#666666'],
  ['brightRed', '--ansi-bright-red', '#f14c4c'],
  ['brightGreen', '--ansi-bright-green', '#23d18b'],
  ['brightYellow', '--ansi-bright-yellow', '#f5f543'],
  ['brightBlue', '--ansi-bright-blue', '#3b8eea'],
  ['brightMagenta', '--ansi-bright-magenta', '#d670d6'],
  ['brightCyan', '--ansi-bright-cyan', '#29b8db'],
  ['brightWhite', '--ansi-bright-white', '#e5e5e5'],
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
    (theme as Record<string, string>)[key] = read(name, fallback);
  }
  return theme;
}

/** Read from the terminal's own element so region overrides (Plan 4) apply. */
export function readXtermTheme(el: Element): ITheme {
  const style = getComputedStyle(el);
  return buildXtermTheme((name, fallback) => style.getPropertyValue(name).trim() || fallback);
}
