/**
 * Small React render helpers for component tests (no testing-library in this repo).
 */

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Rendered {
  container: HTMLDivElement;
  rerender: (element: React.ReactElement) => Promise<void>;
  unmount: () => Promise<void>;
}

export async function render(element: React.ReactElement): Promise<Rendered> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    rerender: async (next) => {
      await act(async () => {
        root.render(next);
      });
    },
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function need<T extends Element>(el: T | null): T {
  if (!el) throw new Error('element not found');
  return el;
}

export async function click(el: Element | null): Promise<void> {
  const target = need(el) as HTMLElement;
  await act(async () => {
    target.click();
  });
}

/** Sets an input or textarea value the way React notices, then fires `input` */
export async function typeInto(el: Element | null, value: string): Promise<void> {
  const target = need(el);
  const proto =
    target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export async function selectValue(el: Element | null, value: string): Promise<void> {
  const target = need(el);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

export async function pressKey(el: Element | null, key: string): Promise<void> {
  const target = need(el);
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

/** React's onBlur listens to focusout */
export async function blurElement(el: Element | null): Promise<void> {
  const target = need(el);
  await act(async () => {
    target.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}

export const byTestId = (root: ParentNode, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

export const allByTestId = (root: ParentNode, prefix: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`),
];
