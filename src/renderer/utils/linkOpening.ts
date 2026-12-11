/**
 * Decides where a clicked link opens: straight to a target, or ask with the
 * Chrome profile picker. Pure functions; the link slice does the I/O.
 */

import type { LinkProfilesState, LinkTarget } from '@shared/types/linkProfiles';

export type LinkAction = { type: 'open'; target: LinkTarget } | { type: 'ask' };

const SYSTEM: LinkTarget = { kind: 'system' };

function isBrowserUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function decideLinkAction(input: {
  url: string;
  repositoryId: string | null;
  state: LinkProfilesState | null;
  /** Option-click: show the picker even when the repo has a saved choice */
  forcePicker?: boolean;
}): LinkAction {
  const { url, repositoryId, state, forcePicker } = input;
  if (!isBrowserUrl(url) || !state?.chromeAvailable || !repositoryId) {
    return { type: 'open', target: SYSTEM };
  }
  if (forcePicker) return { type: 'ask' };

  const choice = state.repoChoices[repositoryId];
  if (!choice) return { type: 'ask' };
  if (choice.kind === 'system') return { type: 'open', target: SYSTEM };

  const exists = state.profiles.some((p) => p.dir === choice.profileDir);
  return { type: 'open', target: exists ? choice : SYSTEM };
}

/** Repository group that holds projectId as one of its worktrees */
export function resolveRepositoryId(
  projectId: string | null | undefined,
  repositoryGroups: readonly { id: string; worktrees: readonly { id: string }[] }[]
): string | null {
  if (!projectId) return null;
  const separatorIndex = projectId.indexOf('::');
  const baseId = separatorIndex >= 0 ? projectId.slice(0, separatorIndex) : projectId;
  const group = repositoryGroups.find((g) =>
    g.worktrees.some((w) => w.id === projectId || w.id === baseId)
  );
  return group?.id ?? null;
}

export interface PickerEntry {
  label: string;
  target: LinkTarget;
}

/** Picker rows: each Chrome profile, then the system default */
export function buildPickerEntries(state: LinkProfilesState): {
  entries: PickerEntry[];
  initialIndex: number;
} {
  const entries: PickerEntry[] = [
    ...state.profiles.map((p) => ({
      label: p.name,
      target: { kind: 'chrome', profileDir: p.dir } as LinkTarget,
    })),
    { label: 'System default', target: SYSTEM },
  ];
  const lastIndex = state.profiles.findIndex((p) => p.dir === state.lastProfileDir);
  return { entries, initialIndex: Math.max(lastIndex, 0) };
}
