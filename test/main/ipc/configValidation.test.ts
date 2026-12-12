import { describe, expect, it } from 'vitest';
import * as path from 'path';

import { validateConfigUpdatePayload } from '../../../src/main/ipc/configValidation';

describe('configValidation', () => {
  it('accepts valid general updates', () => {
    const result = validateConfigUpdatePayload('general', { launchAtLogin: true });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.section).toBe('general');
      expect(result.data).toEqual({ launchAtLogin: true });
    }
  });

  it('rejects the removed general.theme key', () => {
    const result = validateConfigUpdatePayload('general', { theme: 'dark' });
    expect(result.valid).toBe(false);
  });

  it('accepts appearance.themeId', () => {
    const result = validateConfigUpdatePayload('appearance', { themeId: 'dracula-classic' });
    expect(result).toEqual({
      valid: true,
      section: 'appearance',
      data: { themeId: 'dracula-classic' },
    });
  });

  it('rejects bad appearance updates', () => {
    expect(validateConfigUpdatePayload('appearance', { themeId: '' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { themeId: 'Bad Id' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { themeId: 3 }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', { other: 'x' }).valid).toBe(false);
    expect(validateConfigUpdatePayload('appearance', null).valid).toBe(false);
  });

  it('accepts appearance.typography with both keys', () => {
    const typography = { uiFont: 'Inter', codeFont: null };
    expect(validateConfigUpdatePayload('appearance', { typography })).toEqual({
      valid: true,
      section: 'appearance',
      data: { typography },
    });
  });

  it('rejects bad typography', () => {
    const bad: unknown[] = [
      null,
      'Inter',
      { uiFont: 'Inter' },
      { uiFont: 'Inter', codeFont: null, extra: 1 },
      { uiFont: '', codeFont: null },
      { uiFont: 'url(x)', codeFont: null },
      { uiFont: 'x'.repeat(201), codeFont: null },
      { uiFont: 3, codeFont: null },
    ];
    for (const typography of bad) {
      expect(validateConfigUpdatePayload('appearance', { typography }).valid).toBe(false);
    }
  });

  it('accepts general.autoExpandAIGroups boolean toggle', () => {
    const resultOn = validateConfigUpdatePayload('general', { autoExpandAIGroups: true });
    expect(resultOn.valid).toBe(true);
    if (resultOn.valid) {
      expect(resultOn.data).toEqual({ autoExpandAIGroups: true });
    }

    const resultOff = validateConfigUpdatePayload('general', { autoExpandAIGroups: false });
    expect(resultOff.valid).toBe(true);
    if (resultOff.valid) {
      expect(resultOff.data).toEqual({ autoExpandAIGroups: false });
    }
  });

  it('rejects non-boolean general.autoExpandAIGroups', () => {
    const result = validateConfigUpdatePayload('general', { autoExpandAIGroups: 'yes' });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('boolean');
    }
  });

  it('accepts absolute general.claudeRootPath updates', () => {
    const result = validateConfigUpdatePayload('general', {
      claudeRootPath: '/Users/test/.claude',
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.section).toBe('general');
      expect(result.data).toEqual({
        claudeRootPath: path.resolve('/Users/test/.claude'),
      });
    }
  });

  it('rejects relative general.claudeRootPath updates', () => {
    const result = validateConfigUpdatePayload('general', {
      claudeRootPath: '.claude',
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('absolute path');
    }
  });

  it('rejects invalid section names', () => {
    const result = validateConfigUpdatePayload('invalid-section', { theme: 'dark' });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('Section must be one of');
    }
  });

  it('rejects unknown notification keys', () => {
    const result = validateConfigUpdatePayload('notifications', { unknownField: true });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('not supported');
    }
  });

  it('accepts valid notifications.triggers payload', () => {
    const result = validateConfigUpdatePayload('notifications', {
      triggers: [
        {
          id: 'trigger-1',
          name: 'test',
          enabled: true,
          contentType: 'tool_result',
          mode: 'error_status',
          requireError: true,
        },
      ],
    });
    expect(result.valid).toBe(true);
  });

  it('rejects invalid notifications.triggers payload', () => {
    const result = validateConfigUpdatePayload('notifications', {
      triggers: [{ id: 'missing-required-fields' }],
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('valid trigger');
    }
  });

  it('rejects out-of-range snoozeMinutes', () => {
    const result = validateConfigUpdatePayload('notifications', { snoozeMinutes: 0 });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain('between 1 and');
    }
  });

  it('accepts a list of tool names to open by default', () => {
    const result = validateConfigUpdatePayload('display', {
      expandTools: ['Bash', 'Read', 'Bash', 'other'],
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({ expandTools: ['Bash', 'Read', 'other'] });
    }
  });

  it('rejects expandTools that is not a list of names', () => {
    expect(validateConfigUpdatePayload('display', { expandTools: true }).valid).toBe(false);
    expect(validateConfigUpdatePayload('display', { expandTools: ['Bash', 3] }).valid).toBe(false);
    expect(validateConfigUpdatePayload('display', { expandTools: [''] }).valid).toBe(false);
  });

  it('accepts a default permission mode the app can start in', () => {
    for (const mode of ['settings', 'default', 'acceptEdits', 'plan', 'auto']) {
      const result = validateConfigUpdatePayload('general', { defaultPermissionMode: mode });
      expect(result.valid).toBe(true);
    }
  });

  it('rejects modes the app cannot start in', () => {
    for (const mode of ['bypassPermissions', 'dontAsk', '', null]) {
      const result = validateConfigUpdatePayload('general', { defaultPermissionMode: mode });
      expect(result.valid).toBe(false);
    }
  });

  it('accepts valid display updates', () => {
    const result = validateConfigUpdatePayload('display', {
      compactMode: true,
      syntaxHighlighting: false,
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.section).toBe('display');
      expect(result.data).toEqual({
        compactMode: true,
        syntaxHighlighting: false,
      });
    }
  });
});
