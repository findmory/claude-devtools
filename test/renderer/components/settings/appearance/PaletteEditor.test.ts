import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PaletteEditor } from '../../../../../src/renderer/components/settings/appearance/PaletteEditor';

import { allByTestId, byTestId, pressKey, render, type Rendered, typeInto } from './render';

import type { ThemeFile } from '../../../../../src/shared/theme/types';

const mine: ThemeFile = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  palette: { background: '#101010', foreground: '#f0f0f0' },
};

describe('PaletteEditor', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('shows 13 slots and sends the edited theme', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(PaletteEditor, { theme: mine, readOnly: false, onChange }));
    expect(allByTestId(view.container, 'palette-').filter((el) => el.dataset.testid!.endsWith('-hex'))).toHaveLength(13);
    await typeInto(byTestId(view.container, 'palette-red-hex'), '#ff5555');
    await pressKey(byTestId(view.container, 'palette-red-hex'), 'Enter');
    expect(onChange).toHaveBeenCalledWith({ ...mine, palette: { ...mine.palette, red: '#ff5555' } });
  });

  it('is read-only for built-ins', async () => {
    view = await render(React.createElement(PaletteEditor, { theme: mine, readOnly: true, onChange: vi.fn() }));
    const inputs = [...view.container.querySelectorAll('input')];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => i.disabled)).toBe(true);
  });
});
