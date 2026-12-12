import { describe, expect, it } from 'vitest';

import { normalizeThemeId } from '../../../../src/renderer/components/settings/hooks/useSettingsConfig';

describe('normalizeThemeId', () => {
  it('keeps built-in and custom ids', () => {
    expect(normalizeThemeId('dracula-classic')).toBe('dracula-classic');
    expect(normalizeThemeId('mine')).toBe('mine');
  });

  it('falls back to default-dark for invalid or missing ids', () => {
    expect(normalizeThemeId('../x')).toBe('default-dark');
    expect(normalizeThemeId(undefined)).toBe('default-dark');
    expect(normalizeThemeId(42)).toBe('default-dark');
  });
});
