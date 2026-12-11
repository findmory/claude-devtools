/**
 * Computes what the Context section shows for a tab: the accumulated context
 * injections at the selected phase (or the latest AI group) and that group's
 * total token usage.
 */

import type {
  ContextInjection,
  ContextPhaseInfo,
  ContextStats,
} from '@renderer/types/contextInjection';
import type { SessionConversation } from '@renderer/types/groups';

export interface SessionContextView {
  injections: ContextInjection[];
  totalTokens: number | undefined;
}

const EMPTY_VIEW: SessionContextView = { injections: [], totalTokens: undefined };

export function computeSessionContextView(
  stats: Map<string, ContextStats> | null,
  conversation: SessionConversation | null,
  phaseInfo: ContextPhaseInfo | null,
  selectedPhase: number | null
): SessionContextView {
  if (!stats || !conversation?.items.length) return EMPTY_VIEW;

  let targetAiGroupId: string | undefined;
  if (selectedPhase !== null && phaseInfo) {
    const phase = phaseInfo.phases.find((p) => p.phaseNumber === selectedPhase);
    if (phase) targetAiGroupId = phase.lastAIGroupId;
  }

  if (!targetAiGroupId) {
    const lastAiItem = [...conversation.items].reverse().find((item) => item.type === 'ai');
    if (lastAiItem?.type !== 'ai') return EMPTY_VIEW;
    targetAiGroupId = lastAiItem.group.id;
  }

  const injections = stats.get(targetAiGroupId)?.accumulatedInjections ?? [];

  let totalTokens: number | undefined;
  const targetItem = conversation.items.find(
    (item) => item.type === 'ai' && item.group.id === targetAiGroupId
  );
  if (targetItem?.type === 'ai') {
    const responses = targetItem.group.responses || [];
    for (let i = responses.length - 1; i >= 0; i--) {
      const msg = responses[i];
      if (msg.type === 'assistant' && msg.usage) {
        const usage = msg.usage;
        totalTokens =
          (usage.input_tokens ?? 0) +
          (usage.output_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0);
        break;
      }
    }
  }

  return { injections, totalTokens };
}
