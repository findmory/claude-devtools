import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditorStatus } from '../../../../../src/renderer/components/settings/appearance/EditorStatus';

import { byTestId, click, render, type Rendered } from './render';

function status(overrides: Partial<Parameters<typeof EditorStatus>[0]> = {}) {
  return React.createElement(EditorStatus, {
    builtIn: false,
    canEditFiles: true,
    status: 'idle',
    error: null,
    canRevert: false,
    onRevert: vi.fn(),
    ...overrides,
  });
}

describe('EditorStatus', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows the built-in banner', async () => {
    view = await render(status({ builtIn: true }));
    expect(view.container.textContent).toContain('Built-in theme. Duplicate to edit.');
  });

  it('says editing needs the desktop app in browser mode', async () => {
    view = await render(status({ builtIn: true, canEditFiles: false }));
    expect(view.container.textContent).toContain('Built-in theme.');
    expect(view.container.textContent).not.toContain('Duplicate to edit.');
  });

  it('shows save progress and errors', async () => {
    view = await render(status({ status: 'saving' }));
    expect(view.container.textContent).toContain('Saving…');
    await view.rerender(status({ status: 'saved' }));
    expect(view.container.textContent).toContain('Saved');
    await view.rerender(status({ status: 'error', error: 'disk full' }));
    expect(view.container.textContent).toContain('Could not save: disk full');
  });

  it('offers Revert after an edit', async () => {
    const onRevert = vi.fn();
    view = await render(status({ canRevert: true, onRevert }));
    expect(byTestId(view.container, 'theme-revert')!.textContent).toBe('Revert');
    await click(byTestId(view.container, 'theme-revert'));
    expect(onRevert).toHaveBeenCalled();
  });
});
