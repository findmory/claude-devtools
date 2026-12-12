import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdvancedRoles } from '../../../../../src/renderer/components/settings/appearance/AdvancedRoles';

import { byTestId, click, render, type Rendered, selectValue } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const pinned: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
  roles: { accent: 'pink', '--prose-body': '#eeeeee', '--color-text': '#ffffff' },
};

describe('AdvancedRoles', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows the locked colors banner while collapsed', async () => {
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange: vi.fn() }));
    expect(byTestId(view.container, 'pins-banner')!.textContent).toContain(
      '2 colors are locked and ignore palette edits'
    );
    expect(byTestId(view.container, 'role-accent-source')).toBeNull();
  });

  it('unpins everything or one variable', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange }));
    await click(byTestId(view.container, 'pins-unpin-all'));
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: { accent: 'pink' } });

    await click(byTestId(view.container, 'advanced-toggle'));
    await click(byTestId(view.container, 'pin-unpin---prose-body'));
    expect(onChange).toHaveBeenLastCalledWith({
      ...pinned,
      roles: { accent: 'pink', '--color-text': '#ffffff' },
    });
  });

  it('sets a role to a slot, to derived, and to a custom color', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: false, onChange }));
    await click(byTestId(view.container, 'advanced-toggle'));
    const source = byTestId(view.container, 'role-accent-source') as HTMLSelectElement;
    expect(source.value).toBe('pink');

    await selectValue(source, 'cyan');
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: { ...pinned.roles, accent: 'cyan' } });

    await selectValue(source, '');
    const { accent: _a, ...rest } = pinned.roles!;
    expect(onChange).toHaveBeenLastCalledWith({ ...pinned, roles: rest });

    await selectValue(byTestId(view.container, 'role-link-source'), '#custom');
    const call = onChange.mock.lastCall![0] as ThemeFile;
    expect(call.roles!.link).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('disables everything when read-only', async () => {
    view = await render(React.createElement(AdvancedRoles, { theme: pinned, readOnly: true, onChange: vi.fn() }));
    expect((byTestId(view.container, 'pins-unpin-all') as HTMLButtonElement).disabled).toBe(true);
    await click(byTestId(view.container, 'advanced-toggle'));
    expect((byTestId(view.container, 'role-accent-source') as HTMLSelectElement).disabled).toBe(true);
  });
});
