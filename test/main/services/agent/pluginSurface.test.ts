import { describe, expect, it, vi } from 'vitest';

import {
  actionRequest,
  attachSurface,
  CLIENT_ID,
  getSurfaceRequester,
  parsePaneRoster,
  readSurfacePush,
  renderPane,
  sanitizeTree,
} from '../../../../src/main/services/agent/pluginSurface';

const press = { plugin: 'source-control', handle: 7 };

describe('getSurfaceRequester', () => {
  it('uses the query object’s own request method', async () => {
    const query = {
      tag: 'q',
      request: vi.fn(function (this: { tag: string }, body: unknown) {
        return Promise.resolve({ self: this.tag, body });
      }),
    };
    const send = getSurfaceRequester(query);
    expect(send).not.toBeNull();
    await expect(send!({ subtype: 'x' })).resolves.toEqual({ self: 'q', body: { subtype: 'x' } });
  });

  it('is null when the SDK has no request method', () => {
    expect(getSurfaceRequester({})).toBeNull();
    expect(getSurfaceRequester(null)).toBeNull();
  });
});

describe('attachSurface', () => {
  it('attaches as a desktop surface that docks panes', async () => {
    const send = vi.fn(() => Promise.resolve({}));
    await attachSurface(send);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subtype: 'ui_attach',
        surface: 'desktop',
        client_id: CLIENT_ID,
        viewport: expect.objectContaining({ isFullscreen: true }),
      })
    );
  });
});

describe('parsePaneRoster', () => {
  it('reads panes and the shown id from a push or an answer', () => {
    const roster = {
      panes: [
        { id: 'source-control', title: 'Source Control', plugin: 'source-control', rows: 24 },
      ],
      shown_id: 'source-control',
    };
    const expected = {
      panes: [{ id: 'source-control', title: 'Source Control', plugin: 'source-control' }],
      shownId: 'source-control',
    };
    expect(parsePaneRoster({ type: 'system', subtype: 'ui_panes', ...roster })).toEqual(expected);
    expect(parsePaneRoster({ subtype: 'success', response: roster })).toEqual(expected);
  });

  it('drops malformed panes and a shown id that is not open', () => {
    expect(
      parsePaneRoster({
        panes: [{ id: 'bad id!' }, { title: 'no id' }, { id: 'ok' }],
        shown_id: 'gone',
      })
    ).toEqual({ panes: [{ id: 'ok', title: 'ok', plugin: '' }], shownId: null });
  });
});

describe('readSurfacePush', () => {
  it('recognizes roster and redraw pushes', () => {
    expect(readSurfacePush({ type: 'system', subtype: 'ui_panes', panes: [] })).toEqual({
      kind: 'panes',
      roster: { panes: [], shownId: null },
    });
    expect(
      readSurfacePush({
        type: 'system',
        subtype: 'ui_invalidate',
        instances: [{ surface: 'desktop', component: 'Pane', instance_id: 'x' }],
      })
    ).toEqual({ kind: 'invalidate', panes: true });
    expect(
      readSurfacePush({
        type: 'system',
        subtype: 'ui_invalidate',
        instances: [{ component: 'AbovePrompt' }],
      })
    ).toEqual({ kind: 'invalidate', panes: false });
    expect(readSurfacePush({ type: 'system', subtype: 'ui_invalidate' })).toEqual({
      kind: 'invalidate',
      panes: true,
    });
  });

  it('ignores other messages', () => {
    expect(readSurfacePush({ type: 'system', subtype: 'init' })).toBeNull();
    expect(readSurfacePush({ type: 'assistant' })).toBeNull();
  });
});

describe('sanitizeTree', () => {
  it('keeps elements, text and press handles', () => {
    const tree = {
      type: 'Box',
      props: { flexDirection: 'column' },
      children: [
        'plain',
        42,
        { type: 'Button', props: { label: 'Push' }, press: { ...press, extra: true } },
        { nope: true },
      ],
    };
    expect(sanitizeTree(tree)).toEqual({
      type: 'Box',
      props: { flexDirection: 'column' },
      children: ['plain', '42', { type: 'Button', props: { label: 'Push' }, press }],
    });
  });

  it('drops bad press handles and non-trees', () => {
    expect(sanitizeTree({ type: 'Button', press: { plugin: 'p', handle: 'x' } })).toEqual({
      type: 'Button',
    });
    expect(sanitizeTree('text')).toBeNull();
    expect(sanitizeTree(null)).toBeNull();
  });

  it('stops at a depth limit', () => {
    let deep: Record<string, unknown> = { type: 'Text' };
    for (let i = 0; i < 100; i++) deep = { type: 'Box', children: [deep] };
    let depth = 0;
    let node = sanitizeTree(deep);
    while (node?.children?.length) {
      node = node.children[0] as typeof node;
      depth += 1;
    }
    expect(depth).toBeLessThanOrEqual(64);
  });
});

describe('renderPane', () => {
  it('asks for the Pane site and returns the tree', async () => {
    const send = vi.fn(() =>
      Promise.resolve({
        subtype: 'success',
        response: { tree: { type: 'Text', children: ['hi'] } },
      })
    );
    await expect(renderPane(send, 'source-control', 54)).resolves.toEqual({
      type: 'Text',
      children: ['hi'],
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        subtype: 'ui_render',
        component: 'Pane',
        instance_id: 'source-control',
        viewport: expect.objectContaining({ columns: 54 }),
      })
    );
  });

  it('fills in the Pane props plugins size their text from', async () => {
    const send = vi.fn(() => Promise.resolve({ response: { tree: { type: 'Box' } } }));
    await renderPane(send, 'source-control', 54, 'Source Control');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        props: {
          title: 'Source Control',
          isFocused: false,
          bodyColumns: 54,
          placement: 'dock',
          scroll: { offset: 0, bodyRows: 40 },
          view: {},
        },
      })
    );
  });
});

describe('actionRequest', () => {
  it('maps presses, typing and picks to their control requests', () => {
    expect(actionRequest('p', { type: 'press', press, key: 'fold:history' })).toEqual({
      subtype: 'ui_press',
      plugin: 'source-control',
      handle: 7,
      key: 'fold:history',
      surface: 'desktop',
    });
    expect(
      actionRequest('p', { type: 'input', press, key: 'msg', kind: 'submit', value: 'fix' })
    ).toMatchObject({
      subtype: 'ui_input',
      kind: 'submit',
      value: 'fix',
      component: 'Pane',
      instance_id: 'p',
    });
    expect(actionRequest('p', { type: 'select', press, value: 'main' })).toMatchObject({
      subtype: 'ui_select',
      value: 'main',
      instance_id: 'p',
    });
  });
});
