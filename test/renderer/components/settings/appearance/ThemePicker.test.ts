import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemePicker } from '../../../../../src/renderer/components/settings/appearance/ThemePicker';

import { allByTestId, byTestId, click, render, type Rendered } from './render';

import type { ThemeListEntry } from '../../../../../src/shared/theme/types';

const ENTRIES: ThemeListEntry[] = [
  { id: 'default-dark', name: 'Default Dark', builtIn: true, swatches: ['#141416', '#fafafa'] },
  { id: 'mine', name: 'Mine', builtIn: false, swatches: ['#101010', '#f0f0f0'] },
  { id: 'mine-2', name: 'Mine', builtIn: false, swatches: ['#202020', '#e0e0e0'] },
];

describe('ThemePicker', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('lists every theme with a swatch strip and marks the active one', async () => {
    view = await render(
      React.createElement(ThemePicker, { entries: ENTRIES, activeId: 'mine', onSelect: vi.fn() })
    );
    const rows = allByTestId(view.container, 'theme-row-');
    expect(rows.map((r) => r.dataset.testid)).toEqual([
      'theme-row-default-dark',
      'theme-row-mine',
      'theme-row-mine-2',
    ]);
    expect(byTestId(view.container, 'theme-row-mine')!.getAttribute('aria-selected')).toBe('true');
    expect(byTestId(view.container, 'theme-row-default-dark')!.getAttribute('aria-selected')).toBe(
      'false'
    );
    expect(byTestId(view.container, 'theme-row-mine')!.querySelectorAll('[data-swatch]')).toHaveLength(2);
    expect(byTestId(view.container, 'theme-row-default-dark')!.textContent).toContain('Built-in');
    // Duplicate names show their id
    expect(byTestId(view.container, 'theme-row-mine-2')!.textContent).toContain('Mine (mine-2)');
  });

  it('activates a theme on click', async () => {
    const onSelect = vi.fn();
    view = await render(
      React.createElement(ThemePicker, { entries: ENTRIES, activeId: 'mine', onSelect })
    );
    await click(byTestId(view.container, 'theme-row-default-dark'));
    expect(onSelect).toHaveBeenCalledWith('default-dark');
  });

  it('does nothing while disabled', async () => {
    const onSelect = vi.fn();
    view = await render(
      React.createElement(ThemePicker, {
        entries: ENTRIES,
        activeId: 'mine',
        disabled: true,
        onSelect,
      })
    );
    await click(byTestId(view.container, 'theme-row-default-dark'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
