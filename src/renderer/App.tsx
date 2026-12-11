import React, { useEffect } from 'react';

import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ContextSwitchOverlay } from './components/common/ContextSwitchOverlay';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LinkProfilePicker } from './components/common/LinkProfilePicker';
import { TabbedLayout } from './components/layout/TabbedLayout';
import { useApplyTheme } from './hooks/useTheme';
import { initializeAgentListeners } from './store/agentListeners';
import { api } from './api';
import { initializeNotificationListeners, useStore } from './store';

export const App = (): React.JSX.Element => {
  // Initialize theme on app load
  useApplyTheme();

  // Dismiss splash screen once React is ready
  useEffect(() => {
    const splash = document.getElementById('splash');
    if (splash) {
      splash.style.opacity = '0';
      setTimeout(() => splash.remove(), 300);
    }
  }, []);

  // Initialize context system (before notification listeners)
  useEffect(() => {
    void useStore.getState().initializeContextSystem();
  }, []);

  // Refresh available contexts when SSH connection state changes
  useEffect(() => {
    if (!api.ssh?.onStatus) return;
    const cleanup = api.ssh.onStatus(() => {
      void useStore.getState().fetchAvailableContexts();
    });
    return cleanup;
  }, []);

  // Initialize IPC event listeners (notifications, file changes)
  useEffect(() => {
    const cleanup = initializeNotificationListeners();
    return cleanup;
  }, []);

  // Agent events (prompt runs, permission requests) and tab-close → stop CLI process
  useEffect(() => {
    const cleanup = initializeAgentListeners();
    return cleanup;
  }, []);

  // Chrome profiles per repo: load choices, and route links main caught (target=_blank)
  useEffect(() => {
    void useStore.getState().loadLinkState();
    return api.links.onOpenRequest((url) => {
      void useStore.getState().openLink(url);
    });
  }, []);

  return (
    <ErrorBoundary>
      <ContextSwitchOverlay />
      <TabbedLayout />
      <ConfirmDialog />
      <LinkProfilePicker />
    </ErrorBoundary>
  );
};
