/**
 * McpServersCard - The app's `/mcp`: MCP servers of the session's process with
 * enable, disable and reconnect. Opening it starts the session's process if it
 * is not running yet (servers show as pending for a moment).
 */

import { useCallback, useEffect, useState } from 'react';

import { api } from '@renderer/api';
import { Loader2, Plug, RefreshCw, X } from 'lucide-react';

import type { AgentMcpServer } from '@shared/types/api';

const STATUS_STYLES: Record<AgentMcpServer['status'], string> = {
  connected: 'text-green-400',
  pending: 'text-text-muted',
  failed: 'text-red-400',
  'needs-auth': 'text-amber-400',
  disabled: 'text-text-muted',
};

const STATUS_LABELS: Record<AgentMcpServer['status'], string> = {
  connected: 'connected',
  pending: 'connecting',
  failed: 'failed',
  'needs-auth': 'needs sign-in (use the terminal)',
  disabled: 'disabled',
};

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export const McpServersCard = ({
  sessionId,
  cwd,
  onClose,
}: Readonly<{ sessionId: string; cwd: string; onClose: () => void }>): React.JSX.Element => {
  const [servers, setServers] = useState<AgentMcpServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setServers((await api.agent?.getMcpServers(sessionId, cwd)) ?? []);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [sessionId, cwd]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (name: string, run: () => Promise<void> | undefined): Promise<void> => {
    setBusy(name);
    try {
      await run();
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-border-emphasis bg-surface-raised p-3 text-sm shadow-lg">
      <div className="flex items-center gap-2">
        <Plug className="size-4 text-text-secondary" />
        <span className="flex-1 font-medium text-text">MCP servers</span>
        <button
          onClick={() => void load()}
          title="Refresh"
          className="text-text-muted hover:text-text"
        >
          <RefreshCw className="size-3.5" />
        </button>
        <button onClick={onClose} title="Close" className="text-text-muted hover:text-text">
          <X className="size-4" />
        </button>
      </div>
      {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
      {!servers && !error && (
        <div className="mt-2 flex items-center gap-2 text-xs text-text-muted">
          <Loader2 className="size-3 animate-spin" /> Starting Claude Code…
        </div>
      )}
      {servers?.length === 0 && (
        <div className="mt-2 text-xs text-text-muted">No MCP servers are configured here.</div>
      )}
      {servers && servers.length > 0 && (
        <div className="mt-2 grid max-h-64 gap-1 overflow-y-auto">
          {servers.map((s) => {
            const enabled = s.status !== 'disabled';
            return (
              <div
                key={s.name}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-text">{s.name}</div>
                  <div className="truncate text-[11px]">
                    <span className={STATUS_STYLES[s.status]}>{STATUS_LABELS[s.status]}</span>
                    {s.status === 'connected' && (
                      <span className="text-text-muted"> · {s.toolCount} tools</span>
                    )}
                    {s.scope && <span className="text-text-muted"> · {s.scope}</span>}
                    {s.error && <span className="text-text-muted"> · {s.error}</span>}
                  </div>
                </div>
                {busy === s.name ? (
                  <Loader2 className="size-3.5 animate-spin text-text-muted" />
                ) : (
                  <>
                    {enabled && s.status !== 'connected' && (
                      <button
                        onClick={() =>
                          void act(s.name, () =>
                            api.agent?.reconnectMcpServer(sessionId, cwd, s.name)
                          )
                        }
                        className="text-xs text-text-secondary hover:text-text"
                      >
                        Reconnect
                      </button>
                    )}
                    <button
                      onClick={() =>
                        void act(s.name, () =>
                          api.agent?.toggleMcpServer(sessionId, cwd, s.name, !enabled)
                        )
                      }
                      className="text-xs text-text-secondary hover:text-text"
                    >
                      {enabled ? 'Disable' : 'Enable'}
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
