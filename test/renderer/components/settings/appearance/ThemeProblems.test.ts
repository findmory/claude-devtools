import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeProblems } from '../../../../../src/renderer/components/settings/appearance/ThemeProblems';

import { byTestId, click, render, type Rendered } from './render';

const problems = [
  { id: 'Bad Name', name: 'Bad Name.json', errors: ['File name is not a valid theme id'] },
];

describe('ThemeProblems', () => {
  let view: Rendered | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });

  it('lists problems and reveals the file', async () => {
    const onReveal = vi.fn();
    view = await render(
      React.createElement(ThemeProblems, { problems, canReveal: true, onReveal })
    );
    expect(view.container.textContent).toContain('Bad Name.json');
    expect(view.container.textContent).toContain('File name is not a valid theme id');
    await click(byTestId(view.container, 'theme-problem-reveal-Bad Name'));
    expect(onReveal).toHaveBeenCalledWith('Bad Name');
  });

  it('renders nothing without problems', async () => {
    view = await render(
      React.createElement(ThemeProblems, { problems: [], canReveal: true, onReveal: vi.fn() })
    );
    expect(view.container.textContent).toBe('');
  });
});
