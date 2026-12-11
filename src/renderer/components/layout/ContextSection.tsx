/**
 * Right panel section showing the session's visible context.
 */

import { useCallback } from 'react';

import { useSessionContextInjections } from '@renderer/hooks/useSessionContextInjections';
import { useStore } from '@renderer/store';
import { Layers } from 'lucide-react';

import { SessionContextPanel } from '../chat/SessionContextPanel/index';

import { RightPanelSection } from './RightPanelSection';

interface ContextSectionProps {
  tabId: string;
  collapsed: boolean;
  onToggle: () => void;
}

export const ContextSection = ({
  tabId,
  collapsed,
  onToggle,
}: Readonly<ContextSectionProps>): React.JSX.Element | null => {
  const { injections, totalTokens, phaseInfo, selectedPhase, setSelectedPhase, projectRoot } =
    useSessionContextInjections(tabId);
  const requestContextNavigation = useStore((s) => s.requestContextNavigation);

  const onNavigateToTurn = useCallback(
    (turnIndex: number) => requestContextNavigation(tabId, { kind: 'turn', turnIndex }),
    [requestContextNavigation, tabId]
  );
  const onNavigateToTool = useCallback(
    (turnIndex: number, toolUseId: string) =>
      requestContextNavigation(tabId, { kind: 'tool', turnIndex, toolUseId }),
    [requestContextNavigation, tabId]
  );
  const onNavigateToUserGroup = useCallback(
    (turnIndex: number) => requestContextNavigation(tabId, { kind: 'userGroup', turnIndex }),
    [requestContextNavigation, tabId]
  );

  if (injections.length === 0) return null;
  const count = injections.length;

  return (
    <RightPanelSection
      title="Context"
      detail={`${count} ${count === 1 ? 'item' : 'items'}`}
      icon={<Layers className="size-3.5 shrink-0" />}
      collapsed={collapsed}
      onToggle={onToggle}
    >
      <SessionContextPanel
        injections={injections}
        projectRoot={projectRoot}
        onNavigateToTurn={onNavigateToTurn}
        onNavigateToTool={onNavigateToTool}
        onNavigateToUserGroup={onNavigateToUserGroup}
        totalSessionTokens={totalTokens}
        phaseInfo={phaseInfo ?? undefined}
        selectedPhase={selectedPhase}
        onPhaseChange={setSelectedPhase}
      />
    </RightPanelSection>
  );
};
