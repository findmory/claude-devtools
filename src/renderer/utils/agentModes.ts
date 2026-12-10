/**
 * Permission mode and model labels for the composer, and Shift+Tab cycling.
 */

import type { AgentModel, AgentPermissionMode } from '@shared/types/api';

export const MODE_LABELS: Record<AgentPermissionMode, string> = {
  default: 'Ask before edits',
  acceptEdits: 'Accept edits',
  plan: 'Plan mode',
  auto: 'Auto mode',
  dontAsk: "Don't ask",
  bypassPermissions: 'Bypass permissions',
};

export const MODE_DESCRIPTIONS: Record<AgentPermissionMode, string> = {
  default: 'Claude asks before editing files or running commands',
  acceptEdits: 'Claude edits files without asking; commands still ask',
  plan: 'Claude researches and plans, and changes nothing until you approve',
  auto: 'A classifier approves or blocks each action',
  dontAsk: 'Anything not already allowed is denied',
  bypassPermissions: 'Every action runs without asking',
};

/** Modes Shift+Tab steps through, in the CLI's order. */
export const MODE_CYCLE: AgentPermissionMode[] = ['default', 'acceptEdits', 'plan', 'auto'];

/**
 * The mode after `current` in the cycle, skipping modes the CLI refused.
 * A mode outside the cycle (e.g. bypassPermissions) goes back to the start.
 */
export function nextPermissionMode(
  current: AgentPermissionMode | undefined,
  unavailable: ReadonlySet<AgentPermissionMode> = new Set()
): AgentPermissionMode {
  const cycle = MODE_CYCLE.filter((m) => !unavailable.has(m));
  const index = current ? cycle.indexOf(current) : -1;
  return cycle[(index + 1) % cycle.length] ?? 'default';
}

/** Does the status model (alias or full ID) refer to this picker entry? */
export function isSameModel(current: string | undefined, model: AgentModel): boolean {
  if (!current) return false;
  return current === model.value || current === model.resolvedModel;
}

/**
 * The picker entry the status model refers to. An exact value wins; otherwise
 * the first entry resolving to it (aliases such as "default" and "opus" can
 * resolve to the same model).
 */
export function activeModelValue(
  current: string | undefined,
  models: AgentModel[]
): string | undefined {
  if (!current) return models.find((m) => m.value === 'default')?.value;
  return (
    models.find((m) => m.value === current)?.value ??
    models.find((m) => m.resolvedModel === current)?.value
  );
}

/** Short label for the model chip, e.g. "claude-opus-5-5" → "Opus 5.5". */
export function modelLabel(current: string | undefined, models: AgentModel[] = []): string {
  if (!current) return 'Default model';
  const known = models.find((m) => isSameModel(current, m));
  if (known) return known.displayName;
  // claude-<family>-<major>[-<minor>][-<date>]
  const parts = current.toLowerCase().split('-');
  if (parts[0] === 'claude' && parts.length >= 3 && /^[a-z]+$/.test(parts[1])) {
    const [, family, major, minor] = parts;
    const name = family.charAt(0).toUpperCase() + family.slice(1);
    if (/^\d+$/.test(major)) {
      return minor && /^\d{1,2}$/.test(minor) ? `${name} ${major}.${minor}` : `${name} ${major}`;
    }
  }
  return current;
}
