/**
 * RightPanel - Collapsible, resizable column on the right of the window.
 *
 * Hosts an embedded terminal. The terminal button starts a shell in the
 * working directory of the focused pane's active session tab. Collapsing
 * hides the column without unmounting it, so a running shell survives.
 */

import { useCallback, useEffect, useState } from 'react';

import { api, isElectronMode } from '@renderer/api';
import { useStore } from '@renderer/store';
import { selectTabCwd } from '@renderer/utils/sessionCwd';
import { PanelRightClose, SquareTerminal, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { TerminalView } from '../terminal/TerminalView';

const MIN_WIDTH = 280;
const MAX_WIDTH = 1000;
const DEFAULT_WIDTH = 420;

interface TerminalSession {
  /** Changes on every start so React remounts the view */
  key: number;
  cwd: string;
}

function folderName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export const RightPanel = (): React.JSX.Element | null => {
  const { collapsed, toggleRightPanel, activeCwd, isLocal } = useStore(
    useShallow((s) => {
      const tab = s.getActiveTab();
      return {
        collapsed: s.rightPanelCollapsed,
        toggleRightPanel: s.toggleRightPanel,
        activeCwd: tab?.type === 'session' ? selectTabCwd(s, tab.id) : null,
        isLocal: s.activeContextId === 'local',
      };
    })
  );
  const terminalApi = isElectronMode() ? api.terminal : undefined;

  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const [session, setSession] = useState<TerminalSession | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent): void => {
      const next = window.innerWidth - e.clientX;
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next)));
    };
    const handleMouseUp = (): void => setIsResizing(false);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isResizing]);

  const canOpen = !!activeCwd && isLocal;

  const openTerminal = useCallback(() => {
    if (!activeCwd || !isLocal) return;
    setStatus(null);
    setSession((prev) => ({ key: (prev?.key ?? 0) + 1, cwd: activeCwd }));
  }, [activeCwd, isLocal]);

  const closeTerminal = useCallback(() => {
    setSession(null);
    setStatus(null);
  }, []);

  const handleExit = useCallback((exitCode: number) => {
    setSession(null);
    setStatus(`Shell exited with code ${exitCode}.`);
  }, []);

  const handleError = useCallback((message: string) => {
    setSession(null);
    setStatus(`Could not start a shell: ${message}`);
  }, []);

  if (!terminalApi) return null;

  const openTitle = !isLocal
    ? 'Terminal is only available for local sessions'
    : !activeCwd
      ? 'Open a session tab to start a terminal in its folder'
      : session
        ? `Restart terminal in ${activeCwd}`
        : `Open terminal in ${activeCwd}`;

  return (
    <div
      className="relative shrink-0 flex-col border-l"
      style={{
        display: collapsed ? 'none' : 'flex',
        width: `${width}px`,
        backgroundColor: 'var(--color-surface-sidebar)',
        borderColor: 'var(--color-border)',
      }}
    >
      {/* Header */}
      <div
        className="flex h-9 shrink-0 items-center gap-1 border-b px-2"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <button
          type="button"
          onClick={openTerminal}
          disabled={!canOpen}
          title={openTitle}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors enabled:hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          <SquareTerminal className="size-3.5" />
          {session ? 'Restart' : 'Terminal'}
        </button>
        <span
          className="min-w-0 flex-1 truncate text-xs"
          style={{ color: 'var(--color-text-muted)' }}
          title={session?.cwd}
        >
          {session ? folderName(session.cwd) : ''}
        </span>
        {session && (
          <button
            type="button"
            onClick={closeTerminal}
            title="Close terminal"
            className="rounded-md p-1 transition-colors hover:bg-surface-raised"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <X className="size-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={toggleRightPanel}
          title="Hide panel"
          className="rounded-md p-1 transition-colors hover:bg-surface-raised"
          style={{ color: 'var(--color-text-muted)' }}
        >
          <PanelRightClose className="size-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1">
        {session ? (
          <TerminalView
            key={session.key}
            api={terminalApi}
            cwd={session.cwd}
            isVisible={!collapsed}
            onExit={handleExit}
            onError={handleError}
          />
        ) : (
          <div
            className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-xs"
            style={{ color: 'var(--color-text-muted)' }}
          >
            {status && <p>{status}</p>}
            <button
              type="button"
              onClick={openTerminal}
              disabled={!canOpen}
              title={openTitle}
              className="flex items-center gap-2 rounded-md border px-3 py-1.5 transition-colors enabled:hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40"
              style={{ borderColor: 'var(--color-border-emphasis)', color: 'var(--color-text)' }}
            >
              <SquareTerminal className="size-4" />
              Open terminal
            </button>
            <p>
              {canOpen && activeCwd
                ? `Starts a shell in ${activeCwd}`
                : !isLocal
                  ? 'Terminal is only available for local sessions.'
                  : 'Open a session tab to start a terminal in its folder.'}
            </p>
          </div>
        )}
      </div>

      {/* Resize handle */}
      <button
        type="button"
        aria-label="Resize panel"
        className={`absolute left-0 top-0 h-full w-1 cursor-col-resize border-0 bg-transparent p-0 transition-colors hover:bg-blue-500/50 ${
          isResizing ? 'bg-blue-500/50' : ''
        }`}
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
      />
    </div>
  );
};
