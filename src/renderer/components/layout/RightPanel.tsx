/**
 * RightPanel - Collapsible, resizable column on the right of the window.
 *
 * Stacks foldable sections top to bottom: the file the active session tab
 * opened from a link (if any), then the session Context section, then one
 * per plugin pane the active session tab has open (e.g. /git), then the
 * embedded terminal. The panel renders only in the desktop app (Electron).
 * Unfolded
 * sections share the height. The terminal starts a shell in the working
 * directory of the focused pane's active session tab. Hiding the column or
 * folding the terminal keeps it mounted, so a running shell survives.
 */

import { useCallback, useEffect, useState } from 'react';

import { api, isElectronMode } from '@renderer/api';
import { useStore } from '@renderer/store';
import {
  CONTEXT_SECTION_KEY,
  FILE_SECTION_KEY,
  pluginSectionKey,
  TERMINAL_SECTION_KEY,
} from '@renderer/store/slices/uiSlice';
import { selectTabCwd } from '@renderer/utils/sessionCwd';
import { RotateCw, SquareTerminal, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { PluginPane } from '../chat/PluginPane';
import { FileViewerSection } from '../fileViewer/FileViewerSection';
import { TerminalView } from '../terminal/TerminalView';

import { ContextSection } from './ContextSection';
import { RightPanelSection } from './RightPanelSection';

import type { PluginPane as PluginPaneInfo } from '@shared/types/api';

const MIN_WIDTH = 280;
const MAX_WIDTH = 1000;
const DEFAULT_WIDTH = 420;
const NO_PANES: PluginPaneInfo[] = [];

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
  const {
    collapsed,
    collapsedSections,
    toggleSection,
    activeCwd,
    activeSessionId,
    activeTabId,
    openFile,
    isLocal,
    pluginPanes,
  } = useStore(
    useShallow((s) => {
      const tab = s.getActiveTab();
      const isSession = tab?.type === 'session';
      const sessionId = isSession ? (tab.sessionId ?? null) : null;
      return {
        collapsed: s.rightPanelCollapsed,
        collapsedSections: s.rightPanelCollapsedSections,
        toggleSection: s.toggleRightPanelSection,
        activeCwd: isSession ? selectTabCwd(s, tab.id) : null,
        activeSessionId: sessionId,
        activeTabId: isSession ? tab.id : null,
        openFile: isSession ? s.openFilesByTab[tab.id] : undefined,
        isLocal: s.activeContextId === 'local',
        pluginPanes: (sessionId && s.agentSessions[sessionId]?.pluginPanes) || NO_PANES,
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

  // Plugin panes run through the session's CLI, which the app only drives for
  // local sessions with a known folder (the same gate as the prompt composer).
  const showPluginPanes = isLocal && !!activeSessionId && !!activeCwd;
  const terminalCollapsed = !!collapsedSections[TERMINAL_SECTION_KEY];
  const headerButton =
    'rounded p-1 transition-colors hover:bg-[var(--color-surface-overlay)] disabled:cursor-not-allowed disabled:opacity-40';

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
      {openFile && activeTabId && (
        <FileViewerSection
          key={`file:${activeTabId}`}
          tabId={activeTabId}
          file={openFile}
          projectRoot={activeCwd}
          collapsed={!!collapsedSections[FILE_SECTION_KEY]}
          onToggle={() => toggleSection(FILE_SECTION_KEY)}
        />
      )}

      {activeTabId && (
        <ContextSection
          key={`context:${activeTabId}`}
          tabId={activeTabId}
          collapsed={!!collapsedSections[CONTEXT_SECTION_KEY]}
          onToggle={() => toggleSection(CONTEXT_SECTION_KEY)}
        />
      )}

      {showPluginPanes &&
        activeSessionId &&
        pluginPanes.map((pane) => {
          const key = pluginSectionKey(pane.id);
          const paneCollapsed = !!collapsedSections[key];
          return (
            <RightPanelSection
              key={`${activeSessionId}:${pane.id}`}
              title={pane.title}
              collapsed={paneCollapsed}
              onToggle={() => toggleSection(key)}
              actions={
                <button
                  type="button"
                  onClick={() => void api.agent?.closePluginPane(activeSessionId, pane.id)}
                  title={`Close ${pane.title}`}
                  className={headerButton}
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X className="size-3.5" />
                </button>
              }
            >
              <PluginPane sessionId={activeSessionId} paneId={pane.id} />
            </RightPanelSection>
          );
        })}

      <RightPanelSection
        title="Terminal"
        icon={<SquareTerminal className="size-3.5 shrink-0" />}
        detail={session ? folderName(session.cwd) : undefined}
        detailTitle={session?.cwd}
        collapsed={terminalCollapsed}
        onToggle={() => toggleSection(TERMINAL_SECTION_KEY)}
        keepMounted
        actions={
          session && (
            <>
              <button
                type="button"
                onClick={openTerminal}
                disabled={!canOpen}
                title={openTitle}
                className={headerButton}
                style={{ color: 'var(--color-text-muted)' }}
              >
                <RotateCw className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={closeTerminal}
                title="Close terminal"
                className={headerButton}
                style={{ color: 'var(--color-text-muted)' }}
              >
                <X className="size-3.5" />
              </button>
            </>
          )
        }
      >
        {session ? (
          <TerminalView
            key={session.key}
            api={terminalApi}
            cwd={session.cwd}
            isVisible={!collapsed && !terminalCollapsed}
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
      </RightPanelSection>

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
