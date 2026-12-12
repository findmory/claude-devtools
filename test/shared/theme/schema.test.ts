import { describe, expect, it } from 'vitest';

import { resolveTheme } from '../../../src/shared/theme/resolve';
import { isHexColor, parseThemeFile } from '../../../src/shared/theme/schema';

const minimal = { name: 'Mini', palette: { background: '#000000', foreground: '#ffffff' } };

describe('parseThemeFile', () => {
  it('accepts a palette-only file and fills id, version and $schema', () => {
    const r = parseThemeFile(minimal);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.theme).toEqual({
      $schema: 'claude-devtools-theme/v1',
      version: 1,
      id: 'mini',
      name: 'Mini',
      palette: { background: '#000000', foreground: '#ffffff' },
    });
  });

  it('uses options.id over the file id', () => {
    const r = parseThemeFile({ ...minimal, id: 'other' }, { id: 'from-file-name' });
    expect(r.theme?.id).toBe('from-file-name');
  });

  it('rejects non-objects', () => {
    expect(parseThemeFile('x')).toEqual({ errors: ['Theme must be a JSON object'], warnings: [] });
    expect(parseThemeFile([]).theme).toBeUndefined();
  });

  it('makes missing background or foreground fatal', () => {
    const r = parseThemeFile({ name: 'X', palette: { background: '#000000' } });
    expect(r.theme).toBeUndefined();
    expect(r.errors).toEqual(['palette.foreground is required']);
    const r2 = parseThemeFile({ name: 'X', palette: { background: 'nope', foreground: '#fff' } });
    expect(r2.theme).toBeUndefined();
    expect(r2.errors).toEqual([
      'palette.background: "nope" is not a color',
      'palette.background is required',
    ]);
  });

  it('makes missing name, bad id and unknown version fatal', () => {
    expect(parseThemeFile({ palette: minimal.palette }).errors).toEqual(['name is required']);
    expect(parseThemeFile({ ...minimal, id: 'Bad Id' }).errors).toEqual([
      'id: "Bad Id" is not a valid id (a-z, 0-9, -)',
    ]);
    const v2 = parseThemeFile({ ...minimal, version: 2 });
    expect(v2.theme).toBeUndefined();
    expect(v2.errors).toEqual(['version: 2 is not supported (expected 1)']);
  });

  it('drops bad colors with field-level errors and keeps the theme', () => {
    const r = parseThemeFile({
      ...minimal,
      palette: { ...minimal.palette, red: '#GG0000', blue: 'rgb(0, 0, 255)' },
    });
    expect(r.errors).toEqual([
      'palette.red: "#GG0000" is not a color',
      'palette.blue: "rgb(0, 0, 255)" is not a color',
    ]);
    expect(r.theme?.palette).toEqual(minimal.palette);
  });

  it('warns on unknown keys, slots and roles, and drops them', () => {
    const r = parseThemeFile({
      ...minimal,
      extra: 1,
      palette: { ...minimal.palette, teal: '#008080' },
      roles: { 'surface.raised': '#111111', 'not.a.role': '#222222' },
    });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([
      'Unknown key "extra" ignored',
      'palette.teal: unknown slot ignored',
      'roles.not.a.role: unknown role ignored',
    ]);
    expect(r.theme?.roles).toEqual({ 'surface.raised': '#111111' });
  });

  it('accepts slot names, role references and safe pins in roles', () => {
    const r = parseThemeFile({
      ...minimal,
      roles: {
        'syntax.keyword': 'pink',
        'composer.accent': 'error',
        '--prose-body': '#f4f4f5',
        '--evil': 'red; } body {',
        '--quote': 'url("x',
        accent: 'blurple',
      },
    });
    expect(r.theme?.roles).toEqual({
      'syntax.keyword': 'pink',
      'composer.accent': 'error',
      '--prose-body': '#f4f4f5',
    });
    expect(r.errors).toEqual([
      'roles.--evil: "red; } body {" is not an allowed pinned value',
      'roles.--quote: "url(\\"x" is not an allowed pinned value',
      'roles.accent: "blurple" is not a color, palette slot or role',
    ]);
  });

  it('validates regions: keys, properties and values', () => {
    const r = parseThemeFile({
      ...minimal,
      regions: {
        you: { background: 'selection', border: '#bd93f9', glow: '#fff' },
        'claude.code': { background: '#21222C' },
        'claude.prose': { text: 'surface.raised' },
        footer: { background: '#000' },
        right: 'blue',
      },
    });
    expect(r.theme?.regions).toEqual({
      you: { background: 'selection', border: '#bd93f9' },
      'claude.code': { background: '#21222C' },
    });
    expect(r.warnings).toEqual([
      'regions.you.glow: unknown property ignored',
      'regions.footer: unknown region ignored',
    ]);
    expect(r.errors).toEqual([
      'regions.claude.prose.text: "surface.raised" is not a color or palette slot',
      'regions.right must be an object',
    ]);
  });

  it('warns on a foreign $schema', () => {
    expect(
      parseThemeFile({ ...minimal, $schema: 'vscode://schemas/color-theme' }).warnings
    ).toEqual(['$schema: expected "claude-devtools-theme/v1"']);
  });
});

describe('isHexColor', () => {
  it('accepts 3, 6 and 8 digit hex only', () => {
    for (const ok of ['#fff', '#FFFFFF', '#ffffff80']) expect(isHexColor(ok)).toBe(true);
    for (const bad of ['#ffff', 'fff', '#fffff', 'red', 3]) expect(isHexColor(bad)).toBe(false);
  });
});

describe('regions until Plan 4', () => {
  it('resolveTheme ignores regions', () => {
    const theme = parseThemeFile(minimal).theme!;
    const withRegions = { ...theme, regions: { you: { background: '#ff0000' } } };
    expect(resolveTheme(withRegions).vars).toEqual(resolveTheme(theme).vars);
  });
});

describe('hostile input', () => {
  const palette = { background: '#000000', foreground: '#ffffff' };

  it('does not pollute prototypes through __proto__ keys', () => {
    const input: unknown = JSON.parse(
      '{"name":"X","palette":{"background":"#000000","foreground":"#ffffff","__proto__":{"polluted":1}},' +
        '"roles":{"__proto__":{"polluted":1}},"regions":{"__proto__":{"polluted":1}}}'
    );
    const result = parseThemeFile(input);
    expect(result.theme).toBeDefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'palette.__proto__: unknown slot ignored',
        'roles.__proto__: unknown role ignored',
        'regions.__proto__: unknown region ignored',
      ])
    );
  });

  it('rejects names over 100 characters', () => {
    const result = parseThemeFile({ name: 'x'.repeat(101), palette });
    expect(result.theme).toBeUndefined();
    expect(result.errors).toContain('name is longer than 100 characters');
  });

  it('reports roles that are not an object', () => {
    for (const roles of [[], 'accent', 1]) {
      const result = parseThemeFile({ name: 'X', palette, roles });
      expect(result.errors).toContain('roles must be an object');
      expect(result.theme?.roles).toBeUndefined();
    }
  });
});
