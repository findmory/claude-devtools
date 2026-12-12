import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ColorField } from '../../../../../src/renderer/components/settings/appearance/ColorField';

import {
  blurElement,
  byTestId,
  pressKey,
  render,
  type Rendered,
  typeInto,
} from './render';

function field(overrides: Partial<Parameters<typeof ColorField>[0]> = {}) {
  return React.createElement(ColorField, {
    label: 'Red',
    value: '#ff0000',
    effective: '#ff0000',
    clearable: true,
    onChange: vi.fn(),
    testId: 'c',
    ...overrides,
  });
}

describe('ColorField', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('commits a normalized hex on Enter', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex');
    await typeInto(hex, 'AABBCC80');
    await pressKey(hex, 'Enter');
    expect(onChange).toHaveBeenCalledWith('#aabbcc80');
  });

  it('commits on blur', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex');
    await typeInto(hex, '#00ff00');
    await blurElement(hex);
    expect(onChange).toHaveBeenCalledWith('#00ff00');
  });

  it('flags invalid text and does not commit it', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    const hex = byTestId(view.container, 'c-hex')!;
    await typeInto(hex, 'nope');
    await pressKey(hex, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(hex.getAttribute('aria-invalid')).toBe('true');
  });

  it('clears an optional slot and restores a required one', async () => {
    const onChange = vi.fn();
    view = await render(field({ onChange }));
    await typeInto(byTestId(view.container, 'c-hex'), '');
    await pressKey(byTestId(view.container, 'c-hex'), 'Enter');
    expect(onChange).toHaveBeenCalledWith(null);
    await view.unmount();

    const required = vi.fn();
    view = await render(field({ onChange: required, clearable: false }));
    const hex = byTestId(view.container, 'c-hex') as HTMLInputElement;
    await typeInto(hex, '');
    await pressKey(hex, 'Enter');
    expect(required).not.toHaveBeenCalled();
    expect(hex.value).toBe('#ff0000');
  });

  it('keeps alpha when the picker changes', async () => {
    const onChange = vi.fn();
    view = await render(field({ value: '#ff000080', effective: '#ff000080', onChange }));
    const picker = byTestId(view.container, 'c-picker') as HTMLInputElement;
    expect(picker.value).toBe('#ff0000');
    await typeInto(picker, '#00ff00');
    expect(onChange).toHaveBeenCalledWith('#00ff0080');
  });

  it('shows the fallback dimmed when the slot is empty', async () => {
    view = await render(field({ value: null, effective: '#123456' }));
    expect(byTestId(view.container, 'c-swatch')!.dataset.fallback).toBe('true');
    expect((byTestId(view.container, 'c-hex') as HTMLInputElement).placeholder).toBe('#123456');
  });

  it('disables both inputs', async () => {
    view = await render(field({ disabled: true }));
    expect((byTestId(view.container, 'c-hex') as HTMLInputElement).disabled).toBe(true);
    expect((byTestId(view.container, 'c-picker') as HTMLInputElement).disabled).toBe(true);
  });
});
