import { describe, expect, it } from 'vitest';

import {
  defaultDuplicateName,
  lockedColorsMessage,
  normalizeHexInput,
  paletteFields,
  pickerHex,
  pinnedVariables,
  ROLE_GROUPS,
  roleFields,
  setPaletteSlot,
  setRole,
  unpinAll,
  unpinVariable,
  withPickerValue,
} from '../../../src/shared/theme/edit';
import { ROLE_KEYS } from '../../../src/shared/theme/roles';

import type { ThemeFile } from '../../../src/shared/theme/types';

const base: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0', red: '#ff0000' },
  roles: { accent: 'red', '--prose-body': '#eeeeee', '--color-text': '#ffffff' },
};

describe('normalizeHexInput', () => {
  it('accepts 3, 6 and 8 digits with or without #', () => {
    expect(normalizeHexInput('#AbC')).toBe('#abc');
    expect(normalizeHexInput('abc')).toBe('#abc');
    expect(normalizeHexInput(' #AABBCC ')).toBe('#aabbcc');
    expect(normalizeHexInput('aabbcc80')).toBe('#aabbcc80');
  });

  it('rejects anything else', () => {
    for (const bad of ['', '#', '#abcd', '#abcde', 'red', 'rgb(1,2,3)', '#gggggg', '#aabbccdd00']) {
      expect(normalizeHexInput(bad)).toBeNull();
    }
  });
});

describe('picker helpers', () => {
  it('gives the color input plain #rrggbb', () => {
    expect(pickerHex('#abc')).toBe('#aabbcc');
    expect(pickerHex('#aabbcc80')).toBe('#aabbcc');
    expect(pickerHex('not a color')).toBe('#000000');
  });

  it('keeps the previous alpha when the picker changes the color', () => {
    expect(withPickerValue('#112233', '#aabbcc80')).toBe('#11223380');
    expect(withPickerValue('#112233', '#aabbcc')).toBe('#112233');
    expect(withPickerValue('#112233', null)).toBe('#112233');
  });
});

describe('ROLE_GROUPS', () => {
  it('lists every role exactly once', () => {
    const keys = ROLE_GROUPS.flatMap((g) => g.keys);
    expect([...keys].sort()).toEqual([...ROLE_KEYS].sort());
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('paletteFields', () => {
  it('lists 13 slots with explicit values and fallbacks', () => {
    const fields = paletteFields(base);
    expect(fields).toHaveLength(13);
    expect(fields[0]).toEqual({
      slot: 'background',
      value: '#101010',
      effective: '#101010',
      required: true,
    });
    const orange = fields.find((f) => f.slot === 'orange')!;
    expect(orange.value).toBeNull();
    expect(orange.required).toBe(false);
    expect(orange.effective).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('roleFields', () => {
  it('shows explicit values and derived colors', () => {
    const roles = roleFields(base);
    expect(roles.get('accent')).toEqual({ key: 'accent', value: 'red', effective: '#ff0000' });
    expect(roles.get('link')!.value).toBeNull();
    expect(roles.size).toBe(ROLE_KEYS.length);
  });
});

describe('edits', () => {
  it('sets and clears optional palette slots without touching the input', () => {
    const next = setPaletteSlot(base, 'green', '#00ff00');
    expect(next.palette.green).toBe('#00ff00');
    expect(base.palette.green).toBeUndefined();
    expect(setPaletteSlot(next, 'green', null).palette).not.toHaveProperty('green');
  });

  it('never clears background or foreground', () => {
    expect(setPaletteSlot(base, 'background', null)).toBe(base);
    expect(setPaletteSlot(base, 'foreground', null)).toBe(base);
  });

  it('sets and removes roles, dropping an empty roles object', () => {
    const plain: ThemeFile = { ...base, roles: { accent: 'red' } };
    expect(setRole(plain, 'link', 'cyan').roles).toEqual({ accent: 'red', link: 'cyan' });
    expect(setRole(plain, 'accent', null)).not.toHaveProperty('roles');
  });

  it('lists, unpins one and unpins all pinned variables', () => {
    expect(pinnedVariables(base)).toEqual([
      { name: '--color-text', value: '#ffffff' },
      { name: '--prose-body', value: '#eeeeee' },
    ]);
    expect(unpinVariable(base, '--prose-body').roles).toEqual({
      accent: 'red',
      '--color-text': '#ffffff',
    });
    expect(unpinAll(base).roles).toEqual({ accent: 'red' });
    expect(unpinAll({ ...base, roles: { '--x': '1px' } })).not.toHaveProperty('roles');
  });
});

describe('copy', () => {
  it('words the locked colors banner', () => {
    expect(lockedColorsMessage(1)).toBe('1 color is locked and ignores palette edits');
    expect(lockedColorsMessage(126)).toBe('126 colors are locked and ignore palette edits');
  });

  it('names a duplicate', () => {
    expect(defaultDuplicateName('Dracula')).toBe('Dracula copy');
    expect(defaultDuplicateName('x'.repeat(100))).toHaveLength(100);
  });
});
