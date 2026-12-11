/**
 * TextFileView - A text file with line numbers and syntax highlighting.
 * Scrolls to and highlights the target line when one is given.
 */

import { memo, useEffect, useMemo, useRef } from 'react';

import { highlightLine } from '../chat/viewers/syntaxHighlighter';

interface TextFileViewProps {
  content: string;
  /** Highlighter language or alias, e.g. "ts", "md", "text" */
  language: string;
  /** 1-based line to scroll to and highlight */
  targetLine?: number;
}

const TextFileViewInner = ({
  content,
  language,
  targetLine,
}: Readonly<TextFileViewProps>): React.JSX.Element => {
  const lines = useMemo(() => content.replace(/\n$/, '').split('\n'), [content]);
  const highlighted = useMemo(
    () => lines.map((line) => highlightLine(line, language)),
    [lines, language]
  );
  const targetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    targetRef.current?.scrollIntoView({ block: 'center' });
  }, [targetLine, content]);

  const gutterWidth = `${String(lines.length).length + 1}ch`;

  return (
    <div
      className="h-full overflow-auto py-2 font-mono text-xs leading-5"
      style={{ backgroundColor: 'var(--code-bg)', color: 'var(--color-text)' }}
    >
      {lines.map((_line, i) => {
        const lineNumber = i + 1;
        const isTarget = lineNumber === targetLine;
        return (
          <div
            key={lineNumber}
            ref={isTarget ? targetRef : undefined}
            className="flex"
            style={isTarget ? { backgroundColor: 'var(--highlight-bg-inactive)' } : undefined}
          >
            <span
              className="shrink-0 select-none pr-3 text-right"
              style={{ width: gutterWidth, color: 'var(--code-line-number)' }}
            >
              {lineNumber}
            </span>
            <span className="whitespace-pre pr-3">{highlighted[i]}</span>
          </div>
        );
      })}
    </div>
  );
};

export const TextFileView = memo(TextFileViewInner);
