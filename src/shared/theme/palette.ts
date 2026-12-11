import { mix, parseColor, type Rgba } from './color';
import { PALETTE_SLOTS, type PaletteInput, type PaletteSlot } from './types';

export type Palette = Record<PaletteSlot, Rgba>;

const BUILTIN: Record<
  'red' | 'orange' | 'yellow' | 'green' | 'cyan' | 'blue' | 'purple' | 'pink',
  string
> = {
  red: '#ef4444',
  orange: '#f97316',
  yellow: '#eab308',
  green: '#22c55e',
  cyan: '#06b6d4',
  blue: '#3b82f6',
  purple: '#8b5cf6',
  pink: '#ec4899',
};

export function isPaletteSlot(key: string): key is PaletteSlot {
  return (PALETTE_SLOTS as readonly string[]).includes(key);
}

export function resolvePalette(input: PaletteInput): Palette {
  const given = (slot: PaletteSlot): Rgba | null => {
    const v = input[slot];
    return typeof v === 'string' ? parseColor(v) : null;
  };
  const first = (...options: (Rgba | null)[]): Rgba => options.find((o): o is Rgba => o !== null)!;
  const builtin = (slot: keyof typeof BUILTIN): Rgba => parseColor(BUILTIN[slot])!;

  const background = given('background') ?? parseColor('#141416')!;
  const foreground = given('foreground') ?? parseColor('#fafafa')!;
  const selection = given('selection') ?? mix(background, foreground, 0.15);
  const yellow = first(given('yellow'), builtin('yellow'));

  return {
    background,
    foreground,
    selection,
    currentLine: given('currentLine') ?? selection,
    comment: given('comment') ?? mix(foreground, background, 0.55),
    red: first(given('red'), builtin('red')),
    orange: first(given('orange'), yellow),
    yellow,
    green: first(given('green'), builtin('green')),
    cyan: first(given('cyan'), given('blue'), builtin('cyan')),
    blue: first(given('blue'), given('cyan'), builtin('blue')),
    purple: first(given('purple'), given('pink'), builtin('purple')),
    pink: first(given('pink'), given('purple'), builtin('pink')),
  };
}
