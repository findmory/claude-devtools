/**
 * Working directory of a session tab.
 */

import { getAllTabs } from '@renderer/store/utils/paneHelpers';

import type { AppState } from '@renderer/store/types';

/**
 * The folder the tab's Claude session works in, or null before it loads.
 * Prefers the exact cwd the CLI recorded: resume looks sessions up by cwd,
 * and the decoded project path can differ (dashes, path casing).
 * A session started from the app has no file yet: use the folder it was started in.
 */
export function selectTabCwd(state: AppState, tabId: string | null | undefined): string | null {
  if (!tabId) return null;
  const detail = state.tabSessionData[tabId]?.sessionDetail;
  const recordedCwd = detail?.messages.find((m) => m.cwd)?.cwd;
  if (recordedCwd ?? detail?.session.projectPath) {
    return recordedCwd ?? detail?.session.projectPath ?? null;
  }
  const tab = getAllTabs(state.paneLayout).find((t) => t.id === tabId);
  return tab?.newSessionCwd ?? null;
}
