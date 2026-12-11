import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';

import { remarkFilePathLinks } from '../../../src/renderer/utils/remarkFilePathLinks';

import type { Link, Paragraph, Root } from 'mdast';

function transform(markdown: string): Root {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkFilePathLinks);
  return processor.runSync(processor.parse(markdown)) as Root;
}

function firstParagraph(markdown: string): Paragraph {
  return transform(markdown).children[0] as Paragraph;
}

function plainText(node: { type: string; value?: string; children?: unknown[] }): string {
  if (typeof node.value === 'string') return node.value;
  return (node.children ?? []).map((c) => plainText(c as typeof node)).join('');
}

describe('remarkFilePathLinks', () => {
  it('wraps a prose path in a marked link and keeps the text around it', () => {
    const p = firstParagraph('The draft is in /tmp/claude-1/x.md. Done.');
    const link = p.children.find((c) => c.type === 'link') as Link;
    expect(link.url).toBe('/tmp/claude-1/x.md');
    expect(link.data?.hProperties).toEqual({ dataFilePath: '/tmp/claude-1/x.md' });
    expect(plainText(p)).toBe('The draft is in /tmp/claude-1/x.md. Done.');
  });

  it('records the line', () => {
    const p = firstParagraph('see src/a.ts:12');
    const link = p.children.find((c) => c.type === 'link') as Link;
    expect(link.data?.hProperties).toEqual({ dataFilePath: 'src/a.ts', dataFileLine: 12 });
    expect(plainText(link)).toBe('src/a.ts:12');
  });

  it('marks paths inside emphasis and list items', () => {
    const root = transform('- **docs/a.md**');
    expect(JSON.stringify(root)).toContain('"dataFilePath":"docs/a.md"');
  });

  it('leaves author links, inline code and code blocks alone', () => {
    const root = transform('[docs/a.md](docs/a.md) `src/b.ts`\n\n```\nsrc/c.ts\n```');
    expect(JSON.stringify(root)).not.toContain('dataFilePath');
  });

  it('leaves URLs to remark-gfm', () => {
    const root = transform('see https://example.com/a/b.md');
    expect(JSON.stringify(root)).not.toContain('dataFilePath');
  });
});
