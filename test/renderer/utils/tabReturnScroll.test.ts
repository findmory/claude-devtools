import { describe, expect, it } from 'vitest';

import { pickReturnScroll } from '../../../src/renderer/utils/tabReturnScroll';

const items = [
  { id: 'u1', type: 'user' },
  { id: 'a1', type: 'ai' },
  { id: 'u2', type: 'user' },
  { id: 'a2', type: 'ai' },
  { id: 'a3', type: 'ai' },
];

describe('pickReturnScroll', () => {
  it('goes to the bottom for a tab never seen', () => {
    expect(pickReturnScroll({ atBottom: null, scrollTop: 0, lastItemId: null }, items)).toEqual({
      kind: 'bottom',
    });
  });

  it('goes to the first response that arrived while away', () => {
    expect(pickReturnScroll({ atBottom: true, scrollTop: 900, lastItemId: 'a1' }, items)).toEqual({
      kind: 'item',
      itemId: 'a2',
    });
  });

  it('prefers new responses over a remembered reading spot', () => {
    expect(pickReturnScroll({ atBottom: false, scrollTop: 120, lastItemId: 'u2' }, items)).toEqual({
      kind: 'item',
      itemId: 'a2',
    });
  });

  it('restores a reading spot when nothing new arrived', () => {
    expect(pickReturnScroll({ atBottom: false, scrollTop: 120, lastItemId: 'a3' }, items)).toEqual({
      kind: 'restore',
      scrollTop: 120,
    });
  });

  it('goes to the bottom when it was there and nothing new arrived', () => {
    expect(pickReturnScroll({ atBottom: true, scrollTop: 900, lastItemId: 'a3' }, items)).toEqual({
      kind: 'bottom',
    });
  });

  it('ignores new prompts without a response and unknown last items', () => {
    const withPrompt = [...items, { id: 'u3', type: 'user' }];
    expect(
      pickReturnScroll({ atBottom: true, scrollTop: 900, lastItemId: 'a3' }, withPrompt)
    ).toEqual({ kind: 'bottom' });
    expect(pickReturnScroll({ atBottom: true, scrollTop: 900, lastItemId: 'gone' }, items)).toEqual(
      { kind: 'bottom' }
    );
  });
});
