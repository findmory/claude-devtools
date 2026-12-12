import { describe, expect, it } from 'vitest';

import { formatColor, type Rgba } from '../../../src/shared/theme/color';
import { resolvePalette } from '../../../src/shared/theme/palette';
import { deriveRoles, type Roles, ROLE_KEYS, type RoleKey } from '../../../src/shared/theme/roles';

const palette = resolvePalette({
  background: '#282A36',
  foreground: '#F8F8F2',
  comment: '#6272A4',
  red: '#FF5555',
  orange: '#FFB86C',
  yellow: '#F1FA8C',
  green: '#50FA7B',
  cyan: '#8BE9FD',
  purple: '#BD93F9',
  pink: '#FF79C6',
});
const byKey = (roles: Roles): Map<RoleKey, Rgba> =>
  new Map(Object.entries(roles) as [RoleKey, Rgba][]);
const hex = (roles: Roles, k: RoleKey): string => formatColor(byKey(roles).get(k)!);

describe('deriveRoles', () => {
  it('derives every role key', () => {
    const roles = deriveRoles(palette, {});
    for (const k of ROLE_KEYS) expect(byKey(roles).get(k), k).toBeDefined();
  });

  it('maps syntax and status roles to palette slots', () => {
    const roles = deriveRoles(palette, {});
    expect(hex(roles, 'syntax.keyword')).toBe('#ff79c6');
    expect(hex(roles, 'syntax.string')).toBe('#f1fa8c');
    expect(hex(roles, 'syntax.comment')).toBe('#6272a4');
    expect(hex(roles, 'error')).toBe('#ff5555');
    expect(hex(roles, 'accent')).toBe('#bd93f9');
    expect(hex(roles, 'ansi.magenta')).toBe('#bd93f9');
  });

  it('derives borders as translucent foreground', () => {
    const roles = deriveRoles(palette, {});
    expect(hex(roles, 'border.emphasis')).toBe('rgba(248, 248, 242, 0.1)');
  });

  it('accepts explicit hex, slot names and role references', () => {
    const roles = deriveRoles(palette, {
      'surface.raised': '#2F3241',
      'syntax.keyword': 'cyan',
      'composer.accent': 'error',
    });
    expect(hex(roles, 'surface.raised')).toBe('#2f3241');
    expect(hex(roles, 'user.bg')).toBe('#2f3241'); // user.bg follows surface.raised
    expect(hex(roles, 'syntax.keyword')).toBe('#8be9fd');
    expect(hex(roles, 'composer.accent')).toBe('#ff5555');
  });

  it('falls back to the default on invalid values and cycles', () => {
    const base = deriveRoles(palette, {});
    const roles = deriveRoles(palette, { accent: 'link', link: 'accent', error: 'nope' });
    expect(hex(roles, 'error')).toBe(hex(base, 'error'));
    // accent -> link -> accent: the role that closes the cycle (link) uses its default,
    // and accent follows link.
    expect(hex(roles, 'link')).toBe(hex(base, 'link'));
    expect(hex(roles, 'accent')).toBe(hex(base, 'link'));
  });
});

describe('frozen role additions', () => {
  it('derives hover, selection, search and diff backgrounds from the palette', () => {
    const p = resolvePalette({
      background: '#282A36',
      foreground: '#F8F8F2',
      selection: '#44475A',
      currentLine: '#6272A4',
      yellow: '#F1FA8C',
      green: '#50FA7B',
      red: '#FF5555',
    });
    const roles = deriveRoles(p, {});
    expect(hex(roles, 'surface.hover')).toBe('#6272a4');
    expect(hex(roles, 'selection')).toBe('#44475a');
    expect(hex(roles, 'search.highlightActive')).toBe('rgba(241, 250, 140, 0.7)');
    expect(hex(roles, 'search.highlight')).toBe('rgba(141, 146, 97, 0.5)');
    expect(hex(roles, 'diff.addedBg')).toBe('rgba(80, 250, 123, 0.15)');
    expect(hex(roles, 'diff.removedBg')).toBe('rgba(255, 85, 85, 0.15)');
  });
});

describe('surface.hover fallbacks', () => {
  it('uses selection when currentLine is missing', () => {
    const p = resolvePalette({
      background: '#101010',
      foreground: '#f0f0f0',
      selection: '#334455',
    });
    expect(formatColor(deriveRoles(p, {})['surface.hover'])).toBe('#334455');
  });

  it('uses the derived selection when both are missing', () => {
    const p = resolvePalette({ background: '#101010', foreground: '#f0f0f0' });
    const roles = deriveRoles(p, {});
    expect(formatColor(roles['surface.hover'])).toBe(formatColor(p.selection));
  });
});
