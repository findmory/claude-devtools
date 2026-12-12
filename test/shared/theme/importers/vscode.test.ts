import { describe, expect, it } from 'vitest';

import {
  effectiveTokenColor,
  importVscodeTheme,
} from '../../../../src/shared/theme/importers/vscode';
import { parseThemeFile } from '../../../../src/shared/theme/schema';

const rules = (list: [string, string][]): { selector: string; foreground: string }[] =>
  list.map(([selector, foreground]) => ({ selector, foreground }));

describe('effectiveTokenColor', () => {
  it('picks the longest dot-prefix', () => {
    const r = rules([
      ['keyword', '#111111'],
      ['keyword.control', '#222222'],
      ['keyword.control.flow.x', '#333333'],
    ]);
    expect(effectiveTokenColor(r, 'keyword.control')).toBe('#222222');
    expect(effectiveTokenColor(r, 'keyword.operator')).toBe('#111111');
  });

  it('lets a later rule win a tie', () => {
    const r = rules([
      ['string', '#111111'],
      ['string', '#222222'],
    ]);
    expect(effectiveTokenColor(r, 'string.quoted.double')).toBe('#222222');
  });

  it('matches on segment boundaries only', () => {
    expect(effectiveTokenColor(rules([['key', '#111111']]), 'keyword.control')).toBeNull();
  });
});

describe('importVscodeTheme', () => {
  it('imports a colors-only file as a complete theme', () => {
    const r = importVscodeTheme(
      { colors: { 'editor.background': '#1E1E1E', 'editor.foreground': '#D4D4D4' } },
      { id: 'mini' }
    );
    expect(r.theme).toEqual({
      $schema: 'claude-devtools-theme/v1',
      version: 1,
      id: 'mini',
      name: 'Imported theme',
      palette: { background: '#1e1e1e', foreground: '#d4d4d4' },
    });
    expect(r.usedKeys).toEqual(['editor.background', 'editor.foreground']);
    expect(r.unmappedCount).toBe(0);
    expect(parseThemeFile(r.theme)).toEqual({ theme: r.theme, errors: [], warnings: [] });
  });

  it('takes the first present key per palette slot and keeps alpha', () => {
    const r = importVscodeTheme(
      {
        name: 'Fallbacks',
        colors: {
          'editor.background': '#000',
          foreground: '#ffffff',
          'terminal.ansiRed': '#aa0000',
          errorForeground: '#ff0000',
          'charts.yellow': '#ffff00',
          'terminal.ansiYellow': '#888800',
          'editor.selectionBackground': '#264f7880',
          'workbench.unknown': '#123456',
          'window.activeBorder': null,
        },
      },
      { id: 'f' }
    );
    expect(r.theme.name).toBe('Fallbacks');
    expect(r.theme.palette).toEqual({
      background: '#000000',
      foreground: '#ffffff',
      selection: '#264f7880',
      red: '#aa0000',
      yellow: '#ffff00',
    });
    expect(r.theme.roles).toEqual({
      error: '#ff0000',
      'ansi.red': '#aa0000',
      'ansi.yellow': '#888800',
    });
    expect(r.unmappedCount).toBe(1); // workbench.unknown
    expect(r.warnings).toEqual([]);
  });

  it('imports a tokenColors-only file using the scopeless rule for editor colors', () => {
    const r = importVscodeTheme(
      {
        tokenColors: [
          { settings: { foreground: '#F8F8F2', background: '#282A36' } },
          { scope: 'comment', settings: { foreground: '#6272A4' } },
          { scope: ['keyword', 'storage.type'], settings: { foreground: '#FF79C6' } },
          { scope: 'string, constant.other.symbol', settings: { foreground: '#F1FA8C' } },
          { scope: 'entity.name.type', settings: { foreground: '#8BE9FD', fontStyle: 'italic' } },
          { scope: 'string variable', settings: { foreground: '#000000' } },
          { scope: 'entity.name.function', settings: { fontStyle: 'bold' } },
        ],
      },
      { id: 't', name: 'Tokens' }
    );
    expect(r.theme.palette).toEqual({
      background: '#282a36',
      foreground: '#f8f8f2',
      comment: '#6272a4',
      cyan: '#8be9fd',
      pink: '#ff79c6',
    });
    expect(r.theme.roles).toEqual({
      'syntax.keyword': '#ff79c6',
      'syntax.string': '#f1fa8c',
      'syntax.type': '#8be9fd',
      'syntax.comment': '#6272a4',
      'syntax.operator': '#ff79c6',
    });
  });

  it('leaves pink unset when keyword.control matches another slot', () => {
    const r = importVscodeTheme(
      {
        colors: {
          'editor.background': '#000000',
          'editor.foreground': '#ffffff',
          'charts.purple': '#c586c0',
        },
        tokenColors: [{ scope: 'keyword.control', settings: { foreground: '#C586C0' } }],
      },
      { id: 'p' }
    );
    expect(r.theme.palette.pink).toBeUndefined();
    expect(r.theme.palette.purple).toBe('#c586c0');
  });

  it('maps roles, ANSI and regions from colors', () => {
    const r = importVscodeTheme(
      {
        colors: {
          'editor.background': '#121314',
          'editor.foreground': '#bfbfbf',
          'textLink.foreground': '#48a0c7',
          'diffEditor.insertedTextBackground': '#9ccc2c26',
          'list.hoverBackground': '#262728',
          'editor.findMatchBackground': '#9e6a03',
          'terminal.ansiBrightBlue': '#3b8eea',
          'input.background': '#191a1b',
          'agentsChatInput.background': '#202122',
          'chat.requestBubbleBackground': '#498fae26',
          'sideBar.background': '#191a1b',
          'panel.border': '#2a2b2c',
        },
      },
      { id: 'r' }
    );
    expect(r.theme.roles).toEqual({
      'surface.sidebar': '#191a1b',
      'surface.hover': '#262728',
      'border.default': '#2a2b2c',
      link: '#48a0c7',
      'diff.addedBg': '#9ccc2c26',
      'search.highlightActive': '#9e6a03',
      'ansi.brightBlue': '#3b8eea',
    });
    expect(r.theme.regions).toEqual({
      composer: { background: '#202122' },
      you: { background: '#498fae26' },
      sessions: { background: '#191a1b' },
      right: { border: '#2a2b2c' },
    });
    expect(r.unmappedCount).toBe(1); // input.background lost to agentsChatInput.background
  });

  it('warns about include, string tokenColors and bad colors', () => {
    const r = importVscodeTheme(
      {
        include: './base.json',
        tokenColors: './tokens.tmTheme',
        colors: { 'editor.background': '#000000', 'editor.foreground': 'blue' },
      },
      { id: 'w' }
    );
    expect(r.warnings).toEqual([
      'include "./base.json" is not followed, so colors it would add are missing',
      'colors.editor.foreground: "blue" is not a color',
      'tokenColors points to "./tokens.tmTheme", which is not followed; syntax colors use defaults',
    ]);
    expect(r.theme.palette.foreground).toBeUndefined();
    expect(parseThemeFile(r.theme).errors).toEqual(['palette.foreground is required']);
  });
});
