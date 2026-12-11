import { describe, expect, it } from 'vitest';

import { computeSessionContextView } from '../../../src/renderer/utils/sessionContextView';

import type {
  ContextInjection,
  ContextPhaseInfo,
  ContextStats,
} from '../../../src/renderer/types/contextInjection';
import type { SessionConversation } from '../../../src/renderer/types/groups';

const inj = (id: string): ContextInjection => ({ id }) as unknown as ContextInjection;

function aiItem(id: string, turnIndex: number, usage?: Record<string, number>): unknown {
  return {
    type: 'ai',
    group: {
      id,
      turnIndex,
      responses: usage ? [{ type: 'assistant', usage }] : [],
    },
  };
}

function conversationOf(items: unknown[]): SessionConversation {
  return { items } as unknown as SessionConversation;
}

function statsOf(entries: Record<string, ContextInjection[]>): Map<string, ContextStats> {
  return new Map(
    Object.entries(entries).map(([id, list]) => [
      id,
      { accumulatedInjections: list } as unknown as ContextStats,
    ])
  );
}

describe('computeSessionContextView', () => {
  it('returns nothing without stats or items', () => {
    expect(computeSessionContextView(null, null, null, null)).toEqual({
      injections: [],
      totalTokens: undefined,
    });
    expect(
      computeSessionContextView(statsOf({}), conversationOf([]), null, null).injections
    ).toEqual([]);
  });

  it('uses the last AI group by default and sums its last usage', () => {
    const conversation = conversationOf([
      aiItem('g1', 0, { input_tokens: 1 }),
      { type: 'user', group: { id: 'u1' } },
      aiItem('g2', 1, {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 100,
        cache_creation_input_tokens: 2,
      }),
    ]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });

    const view = computeSessionContextView(stats, conversation, null, null);

    expect(view.injections.map((i) => (i as unknown as { id: string }).id)).toEqual(['a', 'b']);
    expect(view.totalTokens).toBe(117);
  });

  it('uses the selected phase when it exists', () => {
    const conversation = conversationOf([aiItem('g1', 0), aiItem('g2', 1)]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });
    const phaseInfo = {
      phases: [{ phaseNumber: 1, lastAIGroupId: 'g1' }],
    } as unknown as ContextPhaseInfo;

    const view = computeSessionContextView(stats, conversation, phaseInfo, 1);

    expect(view.injections).toHaveLength(1);
    expect(view.totalTokens).toBeUndefined();
  });

  it('falls back to the last AI group when the selected phase is not found', () => {
    const conversation = conversationOf([aiItem('g1', 0), aiItem('g2', 1)]);
    const stats = statsOf({ g1: [inj('a')], g2: [inj('a'), inj('b')] });
    const phaseInfo = { phases: [] } as unknown as ContextPhaseInfo;

    expect(computeSessionContextView(stats, conversation, phaseInfo, 7).injections).toHaveLength(2);
  });

  it('returns nothing when there is no AI group', () => {
    const conversation = conversationOf([{ type: 'user', group: { id: 'u1' } }]);
    expect(computeSessionContextView(statsOf({}), conversation, null, null)).toEqual({
      injections: [],
      totalTokens: undefined,
    });
  });
});
