/**
 * Context data for one session tab, for the right panel's Context section.
 */

import { useCallback, useMemo } from 'react';

import { useStore } from '@renderer/store';
import { computeSessionContextView } from '@renderer/utils/sessionContextView';
import { useShallow } from 'zustand/react/shallow';

import type { ContextInjection, ContextPhaseInfo } from '@renderer/types/contextInjection';

export interface SessionContextInjections {
  injections: ContextInjection[];
  totalTokens: number | undefined;
  phaseInfo: ContextPhaseInfo | null;
  selectedPhase: number | null;
  setSelectedPhase: (phase: number | null) => void;
  projectRoot: string | undefined;
}

export function useSessionContextInjections(tabId: string): SessionContextInjections {
  const {
    conversation,
    sessionContextStats,
    sessionPhaseInfo,
    projectRoot,
    selectedPhase,
    setPhaseForTab,
  } = useStore(
    useShallow((s) => {
      const td = s.tabSessionData[tabId];
      return {
        conversation: td?.conversation ?? s.conversation,
        sessionContextStats: td?.sessionContextStats ?? s.sessionContextStats,
        sessionPhaseInfo: td?.sessionPhaseInfo ?? s.sessionPhaseInfo,
        projectRoot: (td?.sessionDetail ?? s.sessionDetail)?.session?.projectPath,
        selectedPhase: s.tabUIStates.get(tabId)?.selectedContextPhase ?? null,
        setPhaseForTab: s.setSelectedContextPhaseForTab,
      };
    })
  );

  const view = useMemo(
    () =>
      computeSessionContextView(sessionContextStats, conversation, sessionPhaseInfo, selectedPhase),
    [sessionContextStats, conversation, sessionPhaseInfo, selectedPhase]
  );

  const setSelectedPhase = useCallback(
    (phase: number | null) => setPhaseForTab(tabId, phase),
    [setPhaseForTab, tabId]
  );

  return {
    injections: view.injections,
    totalTokens: view.totalTokens,
    phaseInfo: sessionPhaseInfo,
    selectedPhase,
    setSelectedPhase,
    projectRoot,
  };
}
