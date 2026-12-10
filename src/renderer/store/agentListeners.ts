/**
 * Wires main-process agent events into the store, and keeps the main process
 * in step with the open tabs.
 *
 * - Status, permission, resolution and plugin pane events update the agent slice.
 * - When a session finishes or needs approval while its tab isn't visible,
 *   the tab gets a badge and a native notification is shown.
 * - When the last tab for a session closes, its CLI process is stopped.
 */

import { api } from '@renderer/api';

import { getAllTabs } from './utils/paneHelpers';
import { useStore } from './index';

import type { AppState } from './types';
import type { PaneLayout } from '@renderer/types/panes';

/** Session IDs that have at least one open tab. */
export function getOpenSessionIds(layout: PaneLayout): Set<string> {
  const ids = new Set<string>();
  for (const tab of getAllTabs(layout)) {
    if (tab.type === 'session' && tab.sessionId) ids.add(tab.sessionId);
  }
  return ids;
}

/** Session IDs shown in the active tab of some pane. */
export function getVisibleSessionIds(layout: PaneLayout): Set<string> {
  const ids = new Set<string>();
  for (const pane of layout.panes) {
    const active = pane.tabs.find((t) => t.id === pane.activeTabId);
    if (active?.type === 'session' && active.sessionId) ids.add(active.sessionId);
  }
  return ids;
}

function isSessionVisible(state: AppState, sessionId: string): boolean {
  return document.hasFocus() && getVisibleSessionIds(state.paneLayout).has(sessionId);
}

function tabLabelFor(state: AppState, sessionId: string): string | null {
  const tab = getAllTabs(state.paneLayout).find((t) => t.sessionId === sessionId);
  return tab?.label ?? null;
}

function clearAttentionForVisible(): void {
  const state = useStore.getState();
  if (!document.hasFocus()) return;
  for (const sessionId of getVisibleSessionIds(state.paneLayout)) {
    state.agentClearAttention(sessionId);
  }
}

export function initializeAgentListeners(): () => void {
  const agent = api.agent;
  if (!agent) return () => undefined;
  const cleanups: (() => void)[] = [];

  cleanups.push(
    agent.onStatus((status) => {
      const state = useStore.getState();
      const previous = state.agentSessions[status.sessionId]?.status.state;
      state.agentHandleStatus(status);

      const finished = previous === 'running' && status.state !== 'running';
      if (!finished) return;
      const label = tabLabelFor(state, status.sessionId);
      if (!label || isSessionVisible(state, status.sessionId)) return;

      useStore.getState().agentSetAttention(status.sessionId, 'finished');
      const failed = status.state === 'error' || !!status.error;
      void agent.notify(
        status.sessionId,
        failed ? 'Claude stopped with an error' : 'Claude finished',
        label
      );
    })
  );

  cleanups.push(
    agent.onPermission((request) => {
      const state = useStore.getState();
      state.agentHandlePermission(request);
      const label = tabLabelFor(state, request.sessionId);
      if (!label || isSessionVisible(state, request.sessionId)) return;

      state.agentSetAttention(request.sessionId, 'approval');
      const heading = {
        tool: 'Claude needs your approval',
        question: 'Claude has a question',
        plan: 'Claude has a plan for you to review',
      }[request.kind];
      void agent.notify(request.sessionId, heading, `${label}: ${request.title}`);
    })
  );

  cleanups.push(
    agent.onPermissionResolved(({ sessionId, requestId }) => {
      useStore.getState().agentHandlePermissionResolved(sessionId, requestId);
    })
  );

  cleanups.push(
    agent.onPluginPanes((paneState) => {
      useStore.getState().agentHandlePluginPanes(paneState);
    })
  );

  cleanups.push(
    agent.onPluginInvalidate(({ sessionId }) => {
      useStore.getState().agentHandlePluginInvalidate(sessionId);
    })
  );

  cleanups.push(
    agent.onFocusSession((sessionId) => {
      const state = useStore.getState();
      const tab = getAllTabs(state.paneLayout).find((t) => t.sessionId === sessionId);
      if (tab) state.setActiveTab(tab.id);
      state.agentClearAttention(sessionId);
    })
  );

  // Stop a session's CLI process when its last tab closes. Only react to transitions
  // (open → closed): on startup tabs restore asynchronously from an empty set.
  let openIds = getOpenSessionIds(useStore.getState().paneLayout);
  let lastLayout = useStore.getState().paneLayout;
  cleanups.push(
    useStore.subscribe((state) => {
      if (state.paneLayout === lastLayout) return;
      lastLayout = state.paneLayout;

      const nextIds = getOpenSessionIds(state.paneLayout);
      for (const id of openIds) {
        if (!nextIds.has(id)) void agent.closeSession(id);
      }
      openIds = nextIds;
      clearAttentionForVisible();
    })
  );

  window.addEventListener('focus', clearAttentionForVisible);
  cleanups.push(() => window.removeEventListener('focus', clearAttentionForVisible));

  return () => cleanups.forEach((fn) => fn());
}
