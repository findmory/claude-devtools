import { describe, expect, it } from 'vitest';

import { readSettingsDefaults } from '../../../../src/main/services/agent/settingsDefaults';

describe('readSettingsDefaults', () => {
  it('lets project and local settings override user settings', () => {
    const files: Record<string, Record<string, unknown>> = {
      '/cfg/settings.json': { model: 'opus', permissions: { defaultMode: 'acceptEdits' } },
      '/proj/.claude/settings.json': { permissions: { defaultMode: 'plan' } },
      '/proj/.claude/settings.local.json': { model: 'sonnet' },
    };
    expect(readSettingsDefaults('/proj', '/cfg', (p) => files[p] ?? null)).toEqual({
      permissionMode: 'plan',
      model: 'sonnet',
    });
  });

  it('ignores unknown modes', () => {
    expect(
      readSettingsDefaults('/proj', '/cfg', () => ({ permissions: { defaultMode: 'yolo' } }))
    ).toEqual({});
  });
});
