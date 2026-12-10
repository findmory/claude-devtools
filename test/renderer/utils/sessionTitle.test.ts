import { describe, expect, it } from 'vitest';

import { getSessionTitle } from '../../../src/renderer/utils/sessionTitle';

describe('getSessionTitle', () => {
  it('prefers the rename, then the auto title, then the first prompt', () => {
    expect(getSessionTitle({ customTitle: 'Mine', aiTitle: 'Auto', firstMessage: 'hi' })).toBe(
      'Mine'
    );
    expect(getSessionTitle({ aiTitle: 'Auto', firstMessage: 'hi' })).toBe('Auto');
    expect(getSessionTitle({ firstMessage: 'hi' })).toBe('hi');
    expect(getSessionTitle({})).toBeUndefined();
  });
});
