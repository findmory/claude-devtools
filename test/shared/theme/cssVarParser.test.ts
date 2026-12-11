import { describe, expect, it } from 'vitest';

import { parseCssVarBlocks } from '../../../src/shared/theme/cssVarParser';

describe('parseCssVarBlocks', () => {
  it('collects custom properties per selector and strips comments', () => {
    const css = `
      :root {
        --a: #141416; /* main */
        --b: rgba(255, 255, 255, 0.05);
        --shadow: 0 1px 0 0 rgba(255, 255, 255, 0.03);
        color: red;
      }
      :root.light { --a: #f9f9f7; }
      body { font-family: x; }
    `;
    expect(parseCssVarBlocks(css)).toEqual({
      ':root': {
        '--a': '#141416',
        '--b': 'rgba(255, 255, 255, 0.05)',
        '--shadow': '0 1px 0 0 rgba(255, 255, 255, 0.03)',
      },
      ':root.light': { '--a': '#f9f9f7' },
    });
  });

  it('ignores nested at-rule wrappers by only reading innermost blocks', () => {
    const css = `@media (x) { .a { --v: 1px; } }`;
    expect(parseCssVarBlocks(css)).toEqual({ '.a': { '--v': '1px' } });
  });
});
