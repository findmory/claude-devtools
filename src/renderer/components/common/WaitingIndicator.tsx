/**
 * WaitingIndicator - Solid orange dot for a session where Claude is waiting on you
 * (a question, a plan to review, or a tool approval).
 * Shared across SortableTab (tab bar) and SessionItem (sidebar).
 */

import React from 'react';

export const WaitingIndicator = (): React.JSX.Element => (
  <span
    title="Claude is waiting for you"
    className="inline-flex size-2 shrink-0 rounded-full bg-orange-500"
  />
);
