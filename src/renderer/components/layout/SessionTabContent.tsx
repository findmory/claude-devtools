/**
 * SessionTabContent - Renders session content with loading/error states.
 * Each session tab has its own instance to preserve state.
 */

import { useEffect, useMemo } from 'react';

import { isElectronMode } from '@renderer/api';
import { useStore } from '@renderer/store';
import { buildPromptHistory } from '@renderer/utils/composerInput';
import { selectTabCwd } from '@renderer/utils/sessionCwd';
import { sanitizeDisplayContent } from '@shared/utils/contentSanitizer';
import { AlertCircle, MessageSquarePlus, RefreshCw } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { PromptComposer } from '../chat/PromptComposer';

import { MiddlePanel } from './MiddlePanel';

import type { Tab } from '@renderer/types/tabs';

const SessionTabBody = ({
  tab,
  isActive,
}: Readonly<{ tab: Tab; isActive: boolean }>): React.JSX.Element => {
  const { fetchSessionDetail, closeTab, initTabUIState } = useStore(
    useShallow((s) => ({
      fetchSessionDetail: s.fetchSessionDetail,
      closeTab: s.closeTab,
      initTabUIState: s.initTabUIState,
    }))
  );

  // Read loading/error from per-tab data, falling back to global state
  const { sessionDetailError, sessionDetailLoading } = useStore(
    useShallow((s) => {
      const td = s.tabSessionData[tab.id];
      return {
        sessionDetailError: td?.sessionDetailError ?? s.sessionDetailError,
        sessionDetailLoading: td?.sessionDetailLoading ?? s.sessionDetailLoading,
      };
    })
  );

  // Initialize per-tab UI state when this tab is first mounted
  useEffect(() => {
    initTabUIState(tab.id);
  }, [tab.id, initTabUIState]);

  // A session started from the app has no file until the first prompt lands.
  // Once the sidebar lists it, load it like any other session.
  const hasDetail = useStore((s) => !!s.tabSessionData[tab.id]?.sessionDetail);
  const isDraft = !!tab.newSessionCwd && !hasDetail;
  const draftListed = useStore(
    (s) => isDraft && s.sessions.some((session) => session.id === tab.sessionId)
  );
  useEffect(() => {
    if (draftListed && tab.projectId && tab.sessionId) {
      void fetchSessionDetail(tab.projectId, tab.sessionId, tab.id);
    }
  }, [draftListed, fetchSessionDetail, tab.projectId, tab.sessionId, tab.id]);

  if (isDraft) {
    return (
      <div className="flex flex-1 items-center justify-center bg-claude-dark-bg">
        <div className="p-8 text-center">
          <MessageSquarePlus className="mx-auto mb-4 size-10 text-claude-dark-text-secondary opacity-60" />
          <h3 className="mb-2 text-lg font-medium text-claude-dark-text">New session</h3>
          <p className="max-w-md break-all text-sm text-claude-dark-text-secondary">
            {tab.newSessionCwd}
          </p>
          <p className="mt-2 text-xs text-claude-dark-text-secondary opacity-70">
            Type a prompt below to start.
          </p>
        </div>
      </div>
    );
  }

  // Only show loading/error states when this tab is active
  if (!isActive) {
    return (
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-claude-dark-surface">
        <MiddlePanel tabId={tab.id} />
      </div>
    );
  }

  if (sessionDetailError) {
    return (
      <div className="flex flex-1 items-center justify-center bg-claude-dark-bg">
        <div className="p-8 text-center">
          <AlertCircle className="mx-auto mb-4 size-12 text-red-500/70" />
          <h3 className="mb-2 text-lg font-medium text-claude-dark-text">Failed to load session</h3>
          <p className="mb-4 max-w-md text-sm text-claude-dark-text-secondary">
            {sessionDetailError}
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => {
                if (tab.projectId && tab.sessionId) {
                  void fetchSessionDetail(tab.projectId, tab.sessionId, tab.id);
                }
              }}
              className="flex items-center gap-2 rounded-md border border-claude-dark-border bg-claude-dark-surface px-4 py-2 text-sm transition-colors hover:bg-claude-dark-border"
            >
              <RefreshCw className="size-4" />
              Retry
            </button>
            <button
              onClick={() => closeTab(tab.id)}
              className="px-4 py-2 text-sm text-claude-dark-text-secondary transition-colors hover:text-claude-dark-text"
            >
              Close tab
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (sessionDetailLoading) {
    return (
      <div className="flex flex-1 items-center justify-center bg-claude-dark-bg">
        <div className="text-center">
          <div className="mx-auto mb-4 size-8 animate-spin rounded-full border-2 border-claude-dark-text-secondary border-t-claude-dark-text" />
          <p className="text-sm text-claude-dark-text-secondary">Loading session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-claude-dark-surface">
      <MiddlePanel tabId={tab.id} />
    </div>
  );
};

/**
 * Session tab with a prompt composer docked at the bottom. Plugin panes
 * (e.g. /git) show in the window's right panel (RightPanel).
 * The composer sits outside the loading/error branches so typed text and run
 * state survive session refreshes. `data-session-tab-root` scopes the
 * `--composer-overlay` CSS variable the composer publishes for the chat.
 */
export const SessionTabContent = ({
  tab,
  isActive,
}: Readonly<{ tab: Tab; isActive: boolean }>): React.JSX.Element => {
  const { cwd, activeContextId } = useStore(
    useShallow((s) => ({
      cwd: selectTabCwd(s, tab.id),
      activeContextId: s.activeContextId,
    }))
  );

  const conversation = useStore((s) => s.tabSessionData[tab.id]?.conversation);
  // Earlier prompts for Up-arrow recall, as the user typed them (commands shown as /name args)
  const history = useMemo(() => {
    if (!conversation) return [];
    const prompts: string[] = [];
    for (const item of conversation.items) {
      if (item.type !== 'user') continue;
      const raw = item.group.content.rawText ?? item.group.content.text ?? '';
      prompts.push(sanitizeDisplayContent(raw));
    }
    return buildPromptHistory(prompts);
  }, [conversation]);

  const canPrompt = isElectronMode() && activeContextId === 'local' && !!tab.sessionId && !!cwd;

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden" data-session-tab-root>
        <div className="flex min-h-0 flex-1 flex-col">
          <SessionTabBody tab={tab} isActive={isActive} />
        </div>
        {canPrompt && tab.sessionId && cwd && (
          <PromptComposer
            tabId={tab.id}
            sessionId={tab.sessionId}
            cwd={cwd}
            history={history}
            isActive={isActive}
          />
        )}
      </div>
    </div>
  );
};
