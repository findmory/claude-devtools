import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';

import {
  buildTypographyCss,
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_TYPOGRAPHY,
  DEFAULT_UI_FONT_STACK,
  fontStack,
  isSafeFontFamily,
  sanitizeTypography,
} from '../../../src/shared/theme/typography';

const squash = (s: string): string => s.replace(/\s+/g, '');

describe('isSafeFontFamily', () => {
  it('accepts font-family lists', () => {
    expect(isSafeFontFamily('Inter')).toBe(true);
    expect(isSafeFontFamily("'JetBrains Mono', monospace")).toBe(true);
  });

  it('rejects empty, long, non-string and unsafe values', () => {
    for (const bad of [
      '',
      '   ',
      'x'.repeat(201),
      42,
      null,
      'Inter; color: red',
      'Inter } body {',
      'url(https://example.com/x.woff)',
      "'Unclosed",
      'a\u0000b',
    ]) {
      expect(isSafeFontFamily(bad)).toBe(false);
    }
  });
});

describe('sanitizeTypography', () => {
  it('keeps safe values and drops the rest', () => {
    expect(sanitizeTypography({ uiFont: 'Inter', codeFont: 'url(x)' })).toEqual({
      uiFont: 'Inter',
      codeFont: null,
    });
    expect(sanitizeTypography(undefined)).toEqual(DEFAULT_TYPOGRAPHY);
    expect(sanitizeTypography('Inter')).toEqual(DEFAULT_TYPOGRAPHY);
  });
});

describe('buildTypographyCss', () => {
  it('puts the user font first and keeps the built-in stack as fallback', () => {
    expect(fontStack('Inter', DEFAULT_UI_FONT_STACK)).toBe(`Inter, ${DEFAULT_UI_FONT_STACK}`);
    expect(fontStack(null, DEFAULT_UI_FONT_STACK)).toBe(DEFAULT_UI_FONT_STACK);
    expect(buildTypographyCss({ uiFont: 'Inter', codeFont: null })).toBe(
      `:root:root {\n  --font-code: ${DEFAULT_CODE_FONT_STACK};\n  --font-ui: Inter, ${DEFAULT_UI_FONT_STACK};\n}\n`
    );
  });

  it('never emits an unsafe value', () => {
    const css = buildTypographyCss({ uiFont: 'x} body {', codeFont: null } as never);
    expect(css).not.toContain('body {');
  });
});

describe('default stacks match the CSS and Tailwind fallbacks', () => {
  const root = path.resolve(__dirname, '../../..');

  it('index.css body uses var(--font-ui, <ui stack>)', () => {
    const css = fs.readFileSync(path.join(root, 'src/renderer/index.css'), 'utf8');
    expect(squash(css)).toContain(squash(`font-family: var(--font-ui, ${DEFAULT_UI_FONT_STACK})`));
  });

  it('tailwind sans and mono use the variables with the same stacks', () => {
    // The package is "type": "module" but the config is CommonJS, so evaluate it directly.
    // Plugins are stubbed. Only theme.extend.fontFamily matters here.
    const source = fs.readFileSync(path.join(root, 'tailwind.config.js'), 'utf8');
    const mod: { exports: unknown } = { exports: {} };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func
    new Function('module', 'require', source)(mod, () => ({}));
    const config = mod.exports as {
      theme: { extend: { fontFamily: { sans: string[]; mono: string[] } } };
    };
    const { sans, mono } = config.theme.extend.fontFamily;
    expect(squash(sans.join(','))).toBe(squash(`var(--font-ui, ${DEFAULT_UI_FONT_STACK})`));
    expect(squash(mono.join(','))).toBe(squash(`var(--font-code, ${DEFAULT_CODE_FONT_STACK})`));
  });
});
