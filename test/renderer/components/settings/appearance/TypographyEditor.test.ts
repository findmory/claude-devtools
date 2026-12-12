import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TypographyEditor } from '../../../../../src/renderer/components/settings/appearance/TypographyEditor';
import { CODE_FONT_SUGGESTIONS } from '../../../../../src/shared/theme/typography';

import { blurElement, byTestId, click, pressKey, render, type Rendered, typeInto } from './render';

describe('TypographyEditor', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  const base = { uiFont: null, codeFont: 'Fira Code' };

  it('commits a trimmed font on Enter, keeping the other font', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    await typeInto(byTestId(view.container, 'font-ui-input'), '  Inter  ');
    await pressKey(byTestId(view.container, 'font-ui-input'), 'Enter');
    expect(onChange).toHaveBeenCalledWith({ uiFont: 'Inter', codeFont: 'Fira Code' });
  });

  it('commits null for empty text on blur', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    await typeInto(byTestId(view.container, 'font-code-input'), '');
    await blurElement(byTestId(view.container, 'font-code-input'));
    expect(onChange).toHaveBeenCalledWith({ uiFont: null, codeFont: null });
  });

  it('refuses unsafe values', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    const input = byTestId(view.container, 'font-ui-input')!;
    await typeInto(input, 'Inter; color: red');
    await pressKey(input, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(view.container.textContent).toContain('Use a font name or a comma-separated list of fonts.');
  });

  it('resets to the default and suggests fonts', async () => {
    const onChange = vi.fn();
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange }));
    expect(byTestId(view.container, 'font-ui-reset')).toBeNull();
    await click(byTestId(view.container, 'font-code-reset'));
    expect(onChange).toHaveBeenCalledWith({ uiFont: null, codeFont: null });
    const options = [...view.container.querySelectorAll('#font-code-suggestions option')].map(
      (o) => (o as HTMLOptionElement).value
    );
    expect(options).toEqual([...CODE_FONT_SUGGESTIONS]);
  });

  it('previews the code font with its fallback', async () => {
    view = await render(React.createElement(TypographyEditor, { typography: base, disabled: false, onChange: vi.fn() }));
    expect(byTestId(view.container, 'font-code-preview')!.style.fontFamily).toContain('Fira Code');
  });
});
