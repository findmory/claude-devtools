/**
 * The name to show for a session: the user's rename (from the app or /rename),
 * then the title Claude Code generated, then the first prompt.
 */

import type { Session } from '@renderer/types/data';

export function getSessionTitle(
  session: Pick<Session, 'customTitle' | 'aiTitle' | 'firstMessage'>
): string | undefined {
  return session.customTitle ?? session.aiTitle ?? session.firstMessage;
}
