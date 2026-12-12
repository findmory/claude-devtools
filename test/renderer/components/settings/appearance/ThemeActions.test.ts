import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeActions } from '../../../../../src/renderer/components/settings/appearance/ThemeActions';

import { byTestId, click, render, type Rendered, typeInto } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

function props(overrides: Partial<Parameters<typeof ThemeActions>[0]> = {}) {
  return {
    theme: mine,
    builtIn: false,
    busy: false,
    onDuplicate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
    onImportFile: vi.fn(),
    onImportText: vi.fn(),
    ...overrides,
  };
}

describe('ThemeActions', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('hides Rename and Delete for built-in themes', async () => {
    view = await render(React.createElement(ThemeActions, props({ builtIn: true })));
    expect(byTestId(view.container, 'theme-duplicate')).not.toBeNull();
    expect(byTestId(view.container, 'theme-export')).not.toBeNull();
    expect(byTestId(view.container, 'theme-rename')).toBeNull();
    expect(byTestId(view.container, 'theme-delete')).toBeNull();
  });

  it('duplicates with Follow palette by default', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-duplicate'));
    const name = byTestId(view.container, 'duplicate-name') as HTMLInputElement;
    expect(name.value).toBe('Mine copy');
    expect(
      (byTestId(view.container, 'duplicate-mode-follow-palette') as HTMLInputElement).checked
    ).toBe(true);
    expect(view.container.textContent).toContain('Follow palette');
    expect(view.container.textContent).toContain('Exact copy');
    await click(byTestId(view.container, 'duplicate-submit'));
    expect(p.onDuplicate).toHaveBeenCalledWith('Mine copy', 'follow-palette');
  });

  it('duplicates as an exact copy under a typed name', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-duplicate'));
    await typeInto(byTestId(view.container, 'duplicate-name'), '  Night  ');
    await click(byTestId(view.container, 'duplicate-mode-exact'));
    await click(byTestId(view.container, 'duplicate-submit'));
    expect(p.onDuplicate).toHaveBeenCalledWith('Night', 'exact');
  });

  it('renames through an inline field', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-rename'));
    await typeInto(byTestId(view.container, 'rename-name'), 'Renamed');
    await click(byTestId(view.container, 'rename-submit'));
    expect(p.onRename).toHaveBeenCalledWith('Renamed');
  });

  it('imports pasted JSON', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-import-paste'));
    const submit = byTestId(view.container, 'paste-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    await typeInto(byTestId(view.container, 'paste-text'), '{"name":"X"}');
    await click(byTestId(view.container, 'paste-submit'));
    expect(p.onImportText).toHaveBeenCalledWith('{"name":"X"}');
  });

  it('passes the other buttons through', async () => {
    const p = props();
    view = await render(React.createElement(ThemeActions, p));
    await click(byTestId(view.container, 'theme-delete'));
    await click(byTestId(view.container, 'theme-export'));
    await click(byTestId(view.container, 'theme-import-file'));
    expect(p.onDelete).toHaveBeenCalled();
    expect(p.onExport).toHaveBeenCalled();
    expect(p.onImportFile).toHaveBeenCalled();
  });
});
