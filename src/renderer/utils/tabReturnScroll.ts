/**
 * Where a session tab should land when the person switches back to it.
 *
 * Hidden tabs (display: none) lose their scroll position, so ChatHistory
 * records the view while the tab is visible and asks this on return:
 * - New responses arrived while away → the start of the first new one.
 * - The person was reading further up → that exact spot.
 * - Otherwise → the bottom.
 */

export type ReturnScrollTarget =
  | { kind: 'bottom' }
  | { kind: 'restore'; scrollTop: number }
  | { kind: 'item'; itemId: string };

export interface ViewWhenLeft {
  /** Whether the view was at (near) the bottom; null when never seen */
  atBottom: boolean | null;
  scrollTop: number;
  /** Id of the last chat item when the tab was left; null when never seen */
  lastItemId: string | null;
}

export interface ReturnScrollItem {
  id: string;
  type: string;
}

export function pickReturnScroll(
  view: ViewWhenLeft,
  items: readonly ReturnScrollItem[]
): ReturnScrollTarget {
  if (view.lastItemId !== null) {
    const leftAt = items.findIndex((item) => item.id === view.lastItemId);
    if (leftAt !== -1) {
      const firstNew = items.slice(leftAt + 1).find((item) => item.type === 'ai');
      if (firstNew) return { kind: 'item', itemId: firstNew.id };
    }
  }
  if (view.atBottom === false) return { kind: 'restore', scrollTop: view.scrollTop };
  return { kind: 'bottom' };
}
