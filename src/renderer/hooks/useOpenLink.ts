/**
 * Opens an external link through the link slice, so it lands in the Chrome
 * profile chosen for the repository of the tab the link was clicked in.
 * Option-click shows the profile picker even when a choice is saved.
 */

import { useCallback } from 'react';

import { useTabIdOptional } from '@renderer/contexts/useTabUIContext';
import { useStore } from '@renderer/store';

export function useOpenLink(): (url: string, event?: { altKey?: boolean }) => void {
  const tabId = useTabIdOptional();
  const openLink = useStore((s) => s.openLink);
  return useCallback(
    (url: string, event?: { altKey?: boolean }) => {
      void openLink(url, { sourceTabId: tabId, forcePicker: event?.altKey === true });
    },
    [openLink, tabId]
  );
}
