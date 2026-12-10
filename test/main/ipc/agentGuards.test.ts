import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  Notification: vi.fn(),
}));

const { isPluginUiAction } = await import('../../../src/main/ipc/agent');

const press = { plugin: 'source-control', handle: 4 };

describe('isPluginUiAction', () => {
  it('accepts presses, typing and picks', () => {
    expect(isPluginUiAction({ type: 'press', press, key: 'tool:push' })).toBe(true);
    expect(isPluginUiAction({ type: 'input', press, kind: 'submit', value: 'msg' })).toBe(true);
    expect(isPluginUiAction({ type: 'select', press, value: 'main' })).toBe(true);
  });

  it('rejects malformed actions', () => {
    expect(isPluginUiAction(null)).toBe(false);
    expect(isPluginUiAction({ type: 'press' })).toBe(false);
    expect(isPluginUiAction({ type: 'press', press: { plugin: 'x', handle: 1.5 } })).toBe(false);
    expect(isPluginUiAction({ type: 'input', press, kind: 'paste', value: 'x' })).toBe(false);
    expect(
      isPluginUiAction({ type: 'input', press, kind: 'change', value: 'x'.repeat(20_000) })
    ).toBe(false);
    expect(isPluginUiAction({ type: 'drop', press })).toBe(false);
  });
});
