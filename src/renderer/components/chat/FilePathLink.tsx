/**
 * FilePathLink - A path in Claude's output that opens in the right panel's
 * File section. Renders its fallback (how the text looked before this
 * feature) until the main process confirms the file is viewable, and
 * whenever it is refused.
 */

import React from 'react';

import { useTabIdOptional } from '@renderer/contexts/useTabUIContext';
import { useFileViewability } from '@renderer/hooks/useFileViewability';
import { useStore } from '@renderer/store';
import { resolveCandidatePath } from '@renderer/utils/filePathLinks';
import { selectTabCwd } from '@renderer/utils/sessionCwd';

interface FilePathLinkProps {
  /** Path as written: absolute, ~/..., or relative to the session folder */
  path: string;
  /** 1-based target line */
  line?: number;
  /** How the content renders when it is not a link; defaults to the children as they are */
  renderFallback?: (children: React.ReactNode) => React.ReactNode;
  children: React.ReactNode;
}

export const FilePathLink = ({
  path,
  line,
  renderFallback,
  children,
}: Readonly<FilePathLinkProps>): React.JSX.Element => {
  const tabId = useTabIdOptional();
  const cwd = useStore((s) => selectTabCwd(s, tabId));
  const isLocal = useStore((s) => s.activeContextId === 'local');
  const openFileInPane = useStore((s) => s.openFileInPane);

  const resolved = tabId && isLocal ? resolveCandidatePath(path, cwd) : null;
  const viewability = useFileViewability(resolved, cwd);

  if (!tabId || !viewability?.viewable || !viewability.resolvedPath) {
    return <>{renderFallback ? renderFallback(children) : children}</>;
  }

  const target = viewability.resolvedPath;
  return (
    <a
      href={target}
      title={line ? `${target}:${line}` : target}
      className="cursor-pointer no-underline hover:underline"
      style={{ color: 'var(--prose-link)' }}
      draggable={false}
      onAuxClick={(e) => e.preventDefault()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openFileInPane(tabId, { path: target, line });
      }}
    >
      {children}
    </a>
  );
};
