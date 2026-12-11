/**
 * Adds file viewer links to a react-markdown component set:
 * - text marked by remarkFilePathLinks (paths in prose)
 * - inline code that is entirely a path
 * - markdown links whose href has no URL scheme
 * Web links and everything else render through the base components unchanged.
 */

import React from 'react';

import { parseWholePathCandidate } from '@renderer/utils/filePathLinks';
import { FILE_LINE_PROPERTY, FILE_PATH_PROPERTY } from '@renderer/utils/remarkFilePathLinks';

import { FilePathLink } from './FilePathLink';

import type { Components } from 'react-markdown';

/** True below any anchor, so inline code in a link never becomes a nested link */
const InsideAnchorContext = React.createContext(false);

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

interface HastLike {
  properties?: Record<string, unknown>;
  children?: { type: string; value?: string }[];
}

/** The text of an element whose only child is text, else null */
function soleText(node: HastLike | undefined): string | null {
  const only = node?.children?.length === 1 ? node.children[0] : undefined;
  return only?.type === 'text' && typeof only.value === 'string' ? only.value : null;
}

const InlineCode = ({
  BaseCode,
  props,
  path,
  line,
}: Readonly<{
  BaseCode: React.ElementType;
  props: object;
  path: string;
  line?: number;
}>): React.JSX.Element => {
  const insideAnchor = React.useContext(InsideAnchorContext);
  if (insideAnchor) return <BaseCode {...props} />;
  return (
    <FilePathLink path={path} line={line}>
      <BaseCode {...props} />
    </FilePathLink>
  );
};

export function withFilePathLinks(base: Components): Components {
  const BaseAnchor = (base.a ?? 'a') as React.ElementType;
  const BaseCode = (base.code ?? 'code') as React.ElementType;

  return {
    ...base,

    a: (props) => {
      const node = props.node as HastLike | undefined;
      const markedPath = node?.properties?.[FILE_PATH_PROPERTY];
      if (typeof markedPath === 'string') {
        const markedLine = node?.properties?.[FILE_LINE_PROPERTY];
        return (
          <FilePathLink path={markedPath} line={typeof markedLine === 'number' ? markedLine : undefined}>
            <InsideAnchorContext.Provider value>{props.children}</InsideAnchorContext.Provider>
          </FilePathLink>
        );
      }

      const href = props.href;
      if (href && !href.startsWith('#') && !URL_SCHEME.test(href)) {
        const candidate = parseWholePathCandidate(href.split('#')[0], { allowBareFileName: true });
        if (candidate) {
          return (
            <FilePathLink
              path={candidate.path}
              line={candidate.line}
              renderFallback={(children) => <BaseAnchor {...props}>{children}</BaseAnchor>}
            >
              <InsideAnchorContext.Provider value>{props.children}</InsideAnchorContext.Provider>
            </FilePathLink>
          );
        }
      }

      return (
        <BaseAnchor {...props}>
          <InsideAnchorContext.Provider value>{props.children}</InsideAnchorContext.Provider>
        </BaseAnchor>
      );
    },

    code: (props) => {
      const text = soleText(props.node as HastLike | undefined);
      const isInline = !props.className?.includes('language-') && text !== null && !text.includes('\n');
      const candidate = isInline && text ? parseWholePathCandidate(text) : null;
      if (!candidate) return <BaseCode {...props} />;
      return <InlineCode BaseCode={BaseCode} props={props} path={candidate.path} line={candidate.line} />;
    },
  };
}
