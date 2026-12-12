import { describe, expect, it } from 'vitest';

import { formatColor } from '../../../src/shared/theme/color';
import { resolvePalette } from '../../../src/shared/theme/palette';

const hexes = (p: ReturnType<typeof resolvePalette>): Record<string, string> =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k, formatColor(v)]));

describe('resolvePalette', () => {
  it('keeps every slot that is given', () => {
    const p = hexes(
      resolvePalette({
        background: '#282A36',
        foreground: '#F8F8F2',
        selection: '#44475A',
        currentLine: '#6272A4',
        comment: '#6272A4',
        red: '#FF5555',
        orange: '#FFB86C',
        yellow: '#F1FA8C',
        green: '#50FA7B',
        cyan: '#8BE9FD',
        blue: '#6272A4',
        purple: '#BD93F9',
        pink: '#FF79C6',
      })
    );
    expect(p.background).toBe('#282a36');
    expect(p.pink).toBe('#ff79c6');
  });

  it('applies fallback chains', () => {
    const p = hexes(
      resolvePalette({
        background: '#000000',
        foreground: '#ffffff',
        cyan: '#00ffff',
        pink: '#ff00ff',
      })
    );
    expect(p.selection).toBe('#262626'); // background 15% toward foreground
    expect(p.currentLine).toBe(p.selection);
    expect(p.comment).toBe('#737373'); // foreground 55% toward background
    expect(p.blue).toBe('#00ffff'); // blue -> cyan
    expect(p.purple).toBe('#ff00ff'); // purple -> pink
    expect(p.orange).toBe('#eab308'); // orange -> yellow -> built-in yellow
    expect(p.red).toBe('#ef4444'); // built-in
  });

  it('treats invalid values as missing', () => {
    const p = hexes(resolvePalette({ background: '#000000', foreground: '#ffffff', red: 'nope' }));
    expect(p.red).toBe('#ef4444');
  });

  it('falls back to Default Dark background and foreground when the required ones are invalid', () => {
    const p = hexes(resolvePalette({ background: 'x', foreground: 'y' }));
    expect(p.background).toBe('#141416');
    expect(p.foreground).toBe('#fafafa');
  });
});

describe('resolvePalette fallbacks (single slot given)', () => {
  const base = { background: '#000000', foreground: '#ffffff' };

  it('cyan falls back to blue', () => {
    expect(hexes(resolvePalette({ ...base, blue: '#0000ff' })).cyan).toBe('#0000ff');
  });

  it('pink falls back to purple', () => {
    expect(hexes(resolvePalette({ ...base, purple: '#800080' })).pink).toBe('#800080');
  });

  it('orange falls back to a given yellow', () => {
    expect(hexes(resolvePalette({ ...base, yellow: '#ffff00' })).orange).toBe('#ffff00');
  });

  it('currentLine falls back to a given selection', () => {
    expect(hexes(resolvePalette({ ...base, selection: '#333333' })).currentLine).toBe('#333333');
  });
});
