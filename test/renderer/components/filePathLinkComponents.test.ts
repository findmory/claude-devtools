/**
 * File links in rendered markdown. Rendered to static HTML, so effects do not
 * run: without a mocked answer every path stays unconfirmed.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withFilePathLinks } from '../../../src/renderer/components/chat/filePathLinkComponents';
import { createMarkdownComponents } from '../../../src/renderer/components/chat/markdownComponents';
import { createSearchContext } from '../../../src/renderer/components/chat/searchHighlightUtils';
import { TabUIProvider } from '../../../src/renderer/contexts/TabUIContext';
import { useStore } from '../../../src/renderer/store';
import { remarkFilePathLinks } from '../../../src/renderer/utils/remarkFilePathLinks';

import type { FileViewability } from '../../../src/shared/types/api';
import type { Components } from 'react-markdown';

// The answer every FilePathLink gets; undefined means "not confirmed yet"
const viewability = vi.hoisted(() => ({ current: undefined as FileViewability | undefined }));
vi.mock('../../../src/renderer/hooks/useFileViewability', () => ({
  useFileViewability: () => viewability.current,
}));

const CONFIRMED: FileViewability = {
  viewable: true,
  // eslint-disable-next-line sonarjs/publicly-writable-directories -- fixture path, never touched
  resolvedPath: '/tmp/claude-1/x.md',
  kind: 'markdown',
};

function render(markdown: string, components: Components, linked: boolean, tabId?: string): string {
  const tree = React.createElement(
    ReactMarkdown,
    { remarkPlugins: linked ? [remarkGfm, remarkFilePathLinks] : [remarkGfm], components },
    markdown
  );
  return renderToStaticMarkup(
    tabId ? React.createElement(TabUIProvider, { tabId }, tree) : tree
  );
}

const CASES = [
  'The draft is in /private/tmp/claude-501/s/1/scratchpad/epic.md. I have not posted it.',
  'Edit `src/foo.ts:12` next.',
  'See [the spec](docs/spec.md) and [site](https://example.com).',
  '- **docs/a.md** and ~/notes/b.md',
];

describe('withFilePathLinks', () => {
  const initialContextId = useStore.getState().activeContextId;
  afterEach(() => {
    viewability.current = undefined;
    useStore.setState({ activeContextId: initialContextId });
  });

  it.each(CASES)('renders exactly as today while unconfirmed: %s', (markdown) => {
    const base = createMarkdownComponents(null);
    expect(render(markdown, withFilePathLinks(base), true, 'tab-1')).toBe(
      render(markdown, base, false, 'tab-1')
    );
  });

  it('keeps search highlights inside a path', () => {
    const markdown = 'The draft is in /tmp/claude-1/scratchpad/x.md now.';
    const matches = [
      { itemId: 'i', itemType: 'ai' as const, matchIndexInItem: 0, globalIndex: 0 },
    ];
    const ctx = createSearchContext('scratchpad', 'i', matches, 0);
    const html = render(markdown, withFilePathLinks(createMarkdownComponents(ctx)), true, 'tab-1');
    expect(html.match(/data-search-match-index="0"/g)).toHaveLength(1);
  });

  it('keeps search highlights inside a confirmed link', () => {
    viewability.current = CONFIRMED;
    useStore.setState({ activeContextId: 'local' });
    const matches = [
      { itemId: 'i', itemType: 'ai' as const, matchIndexInItem: 0, globalIndex: 0 },
    ];
    const ctx = createSearchContext('claude', 'i', matches, 0);
    const html = render(
      'The draft is in /tmp/claude-1/x.md now.',
      withFilePathLinks(createMarkdownComponents(ctx)),
      true,
      'tab-1'
    );
    expect(html).toMatch(
      /<a href="\/tmp\/claude-1\/x\.md"[^>]*>[^<]*<mark[^>]*data-search-match-index="0"/
    );
  });

  it('does not nest a link inside a markdown link to a file', () => {
    viewability.current = CONFIRMED;
    useStore.setState({ activeContextId: 'local' });
    const html = render(
      '[`/tmp/claude-1/x.md`](/tmp/claude-1/x.md)',
      withFilePathLinks(createMarkdownComponents(null)),
      true,
      'tab-1'
    );
    expect(html.match(/<a[ >]/g)).toHaveLength(1);
  });

  it('keeps a web link as the only link around inline code', () => {
    viewability.current = CONFIRMED;
    useStore.setState({ activeContextId: 'local' });
    const html = render(
      '[`/tmp/claude-1/x.md`](https://example.com)',
      withFilePathLinks(createMarkdownComponents(null)),
      true,
      'tab-1'
    );
    expect(html.match(/<a[ >]/g)).toHaveLength(1);
    expect(html).toContain('<a href="https://example.com"');
    expect(html).not.toContain('<a href="/tmp/claude-1/x.md"');
  });

  it('renders a link once the path is confirmed viewable', () => {
    viewability.current = CONFIRMED;
    useStore.setState({ activeContextId: 'local' });

    const html = render('See /tmp/claude-1/x.md.', withFilePathLinks(createMarkdownComponents(null)), true, 'tab-1');
    expect(html).toContain('<a href="/tmp/claude-1/x.md"');
    expect(html).toContain('>/tmp/claude-1/x.md</a>.');
  });

  it('never links outside a tab', () => {
    viewability.current = CONFIRMED;
    const html = render('See /tmp/claude-1/x.md.', withFilePathLinks(createMarkdownComponents(null)), true);
    expect(html).not.toContain('<a');
  });
});
