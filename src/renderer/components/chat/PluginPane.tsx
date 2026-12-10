/**
 * PluginPane - The body of one pane a Claude Code plugin opened
 * (e.g. /git from the source-control plugin), shown as a section of the
 * right panel.
 *
 * The tree is fetched on mount, on resize, and whenever the plugin redraws
 * (`pluginRevision`). The section unmounts this body while folded, so a
 * folded pane costs nothing.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';
import { useStore } from '@renderer/store';
import { Loader2 } from 'lucide-react';

import { ErrorBoundary } from '../common/ErrorBoundary';

import { PluginUiRenderer } from './PluginUiRenderer';

import type { PluginUiAction, PluginUiNode } from '@shared/types/api';

/** Approximate px per character cell at the pane's text size */
const CELL_WIDTH_PX = 7;
/** Width to ask for before the body has been measured */
const INITIAL_WIDTH_PX = 420;

function columnsFor(width: number): number {
  return Math.max(10, Math.min(500, Math.floor(width / CELL_WIDTH_PX)));
}

export const PluginPane = ({
  sessionId,
  paneId,
}: Readonly<{ sessionId: string; paneId: string }>): React.JSX.Element => {
  const revision = useStore((s) => s.agentSessions[sessionId]?.pluginRevision ?? 0);
  const [tree, setTree] = useState<PluginUiNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [columns, setColumns] = useState(columnsFor(INITIAL_WIDTH_PX));
  const bodyRef = useRef<HTMLDivElement>(null);
  /** Drops answers to stale requests when several are in flight */
  const requestSeq = useRef(0);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      // Zero while the panel is hidden: keep the last real width
      if (entry.contentRect.width > 0) setColumns(columnsFor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const agent = api.agent;
    if (!agent) return;
    const seq = ++requestSeq.current;
    agent
      .renderPluginPane(sessionId, paneId, columns)
      .then((next) => {
        if (seq !== requestSeq.current) return;
        setTree(next);
        setError(next ? null : 'This pane has nothing to show.');
      })
      .catch((e: unknown) => {
        if (seq !== requestSeq.current) return;
        setError(e instanceof Error ? e.message : String(e));
      });
  }, [sessionId, paneId, columns, revision]);

  const onAction = useCallback(
    (action: PluginUiAction) => {
      api.agent?.pluginAction(sessionId, paneId, action).catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
      });
    },
    [sessionId, paneId]
  );

  return (
    <div ref={bodyRef} className="h-full overflow-y-auto p-2">
      {error && (
        <p className="mb-2 text-xs" style={{ color: '#f87171' }}>
          {error}
        </p>
      )}
      {tree ? (
        // A tree from a plugin must never take the app down with it; a redraw retries.
        <ErrorBoundary
          key={revision}
          fallback={
            <p className="text-xs" style={{ color: '#f87171' }}>
              This pane could not be drawn.
            </p>
          }
        >
          <PluginUiRenderer tree={tree} onAction={onAction} />
        </ErrorBoundary>
      ) : (
        !error && (
          <div className="flex justify-center py-6" style={{ color: 'var(--color-text-muted)' }}>
            <Loader2 className="size-4 animate-spin" />
          </div>
        )
      )}
    </div>
  );
};
