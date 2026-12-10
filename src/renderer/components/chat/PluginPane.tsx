/**
 * PluginPane - The right-side panel for panes Claude Code plugins open
 * (e.g. /git from the source-control plugin).
 *
 * The roster comes from the agent slice (pushed by the main process). The
 * shown pane's tree is fetched on open, on resize, and whenever the plugin
 * redraws (`pluginRevision`). Several open panes show as tabs.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';
import { useStore } from '@renderer/store';
import { Loader2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { ErrorBoundary } from '../common/ErrorBoundary';

import { PluginUiRenderer } from './PluginUiRenderer';

import type { PluginUiAction, PluginUiNode } from '@shared/types/api';

/** Approximate px per character cell at the pane's text size */
const CELL_WIDTH_PX = 7;
const PANE_WIDTH_PX = 380;

interface PaneResult {
  paneId: string;
  tree: PluginUiNode | null;
  error: string | null;
}

/** The answer for the shown pane only, so another pane's tree never shows. */
function resultFor(result: PaneResult | null, paneId: string | null): PaneResult | null {
  if (!result || !paneId) return null;
  return result.paneId === paneId ? result : null;
}

function columnsFor(width: number): number {
  return Math.max(10, Math.min(500, Math.floor(width / CELL_WIDTH_PX)));
}

export const PluginPane = ({
  sessionId,
}: Readonly<{ sessionId: string }>): React.JSX.Element | null => {
  const { panes, shownId, revision } = useStore(
    useShallow((s) => {
      const session = s.agentSessions[sessionId];
      return {
        panes: session?.pluginPanes ?? [],
        shownId: session?.shownPluginPaneId ?? null,
        revision: session?.pluginRevision ?? 0,
      };
    })
  );
  /** The last answer, tagged with its pane */
  const [result, setResult] = useState<PaneResult | null>(null);
  const [columns, setColumns] = useState(columnsFor(PANE_WIDTH_PX));
  const bodyRef = useRef<HTMLDivElement>(null);
  /** Drops answers to stale requests when several are in flight */
  const requestSeq = useRef(0);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setColumns(columnsFor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [shownId]);

  useEffect(() => {
    const agent = api.agent;
    if (!agent || !shownId) return;
    const seq = ++requestSeq.current;
    agent
      .renderPluginPane(sessionId, shownId, columns)
      .then((next) => {
        if (seq !== requestSeq.current) return;
        setResult({
          paneId: shownId,
          tree: next,
          error: next ? null : 'This pane has nothing to show.',
        });
      })
      .catch((e: unknown) => {
        if (seq !== requestSeq.current) return;
        setResult((prev) => ({
          paneId: shownId,
          tree: prev?.paneId === shownId ? prev.tree : null,
          error: e instanceof Error ? e.message : String(e),
        }));
      });
  }, [sessionId, shownId, columns, revision]);

  const current = resultFor(result, shownId);
  const tree = current?.tree ?? null;
  const error = current?.error ?? null;

  const onAction = useCallback(
    (action: PluginUiAction) => {
      if (!shownId) return;
      api.agent?.pluginAction(sessionId, shownId, action).catch((e: unknown) => {
        setResult((prev) => ({
          paneId: shownId,
          tree: prev?.paneId === shownId ? prev.tree : null,
          error: e instanceof Error ? e.message : String(e),
        }));
      });
    },
    [sessionId, shownId]
  );

  if (panes.length === 0 || !shownId) return null;
  const shown = panes.find((p) => p.id === shownId);

  return (
    <aside
      className="flex h-full shrink-0 flex-col border-l"
      style={{
        width: PANE_WIDTH_PX,
        borderColor: 'var(--color-border)',
        backgroundColor: 'var(--color-surface)',
      }}
      aria-label={shown?.title ?? 'Plugin pane'}
    >
      <div
        className="flex h-9 shrink-0 items-center gap-1 border-b px-2"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {panes.map((pane) => (
            <button
              key={pane.id}
              type="button"
              onClick={() => void api.agent?.showPluginPane(sessionId, pane.id)}
              className="truncate rounded px-2 py-1 text-xs transition-colors"
              style={{
                color: pane.id === shownId ? 'var(--color-text)' : 'var(--color-text-muted)',
                backgroundColor:
                  pane.id === shownId && panes.length > 1
                    ? 'var(--color-surface-raised)'
                    : undefined,
                fontWeight: pane.id === shownId ? 600 : 400,
              }}
            >
              {pane.title}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void api.agent?.closePluginPane(sessionId, shownId)}
          className="rounded p-1 transition-colors hover:bg-[var(--color-surface-raised)]"
          style={{ color: 'var(--color-text-muted)' }}
          title={`Close ${shown?.title ?? 'pane'}`}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto p-2">
        {error && (
          <p className="mb-2 text-xs" style={{ color: '#f87171' }}>
            {error}
          </p>
        )}
        {tree ? (
          // A tree from a plugin must never take the chat down with it; a redraw retries.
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
    </aside>
  );
};
