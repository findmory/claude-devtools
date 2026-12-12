import { describe, expect, it } from 'vitest';

import { themeSwatches } from '../../../src/shared/theme/summary';

describe('themeSwatches', () => {
  it('returns lowercase hex, never rgba, for translucent colors', () => {
    const swatches = themeSwatches({
      version: 1,
      id: 't',
      name: 'T',
      palette: { background: '#101010', foreground: '#F0F0F0', purple: '#bd93f980' },
    });
    expect(swatches).toHaveLength(8);
    for (const s of swatches) expect(s).toMatch(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/);
    expect(swatches[2]).toBe('#bd93f980');
  });
});
