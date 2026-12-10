/**
 * Pure helpers for the prompt composer: `/` and `@` triggers, completions,
 * command filtering and prompt history.
 */

import type { AgentCommand } from '@shared/types/api';

export interface ComposerTrigger {
  kind: 'slash' | 'mention';
  /** Text typed after the trigger character, up to the caret */
  query: string;
  /** Index of the trigger character */
  start: number;
  /** Caret index (end of the token being completed) */
  end: number;
}

/**
 * Find an active `/command` or `@mention` token at the caret.
 * - `/` only counts at the very start of the input, like the CLI.
 * - `@` counts at the start or after whitespace, and the token must not contain spaces.
 */
export function findTrigger(text: string, caret: number): ComposerTrigger | null {
  const before = text.slice(0, caret);

  const slash = /^\/(\S*)$/.exec(before);
  if (slash) return { kind: 'slash', query: slash[1], start: 0, end: caret };

  const mention = /(?:^|\s)@(\S*)$/.exec(before);
  if (mention) {
    const query = mention[1];
    return { kind: 'mention', query, start: caret - query.length - 1, end: caret };
  }
  return null;
}

/** Format a mention for the prompt. Paths with spaces are quoted. */
export function formatMention(path: string): string {
  return /\s/.test(path) ? `@"${path}"` : `@${path}`;
}

/**
 * Replace the trigger token with the chosen value and a trailing space.
 * Folders keep the caret right after the slash so the user can keep drilling down.
 */
export function applyCompletion(
  text: string,
  trigger: ComposerTrigger,
  value: string,
  options: { trailingSpace?: boolean } = {}
): { text: string; caret: number } {
  const trailingSpace = options.trailingSpace ?? true;
  const after = text.slice(trigger.end).replace(/^\S*/, '');
  const insert = `${value}${trailingSpace && !after.startsWith(' ') ? ' ' : ''}`;
  const next = text.slice(0, trigger.start) + insert + after;
  const caret = trigger.start + insert.length + (trailingSpace && after.startsWith(' ') ? 1 : 0);
  return { text: next, caret };
}

/** Rank commands for the `/` menu: name prefix, alias prefix, name contains, description contains. */
export function filterCommands(commands: readonly AgentCommand[], query: string): AgentCommand[] {
  const q = query.toLowerCase();
  if (!q) return [...commands];
  const scored: { cmd: AgentCommand; score: number }[] = [];
  for (const cmd of commands) {
    const name = cmd.name.toLowerCase();
    let score = -1;
    if (name.startsWith(q)) score = 0;
    else if (cmd.aliases?.some((a) => a.toLowerCase().startsWith(q))) score = 1;
    else if (name.includes(q)) score = 2;
    else if (cmd.description.toLowerCase().includes(q)) score = 3;
    if (score >= 0) scored.push({ cmd, score });
  }
  scored.sort((a, b) => a.score - b.score || a.cmd.name.length - b.cmd.name.length);
  return scored.map((s) => s.cmd);
}

/**
 * Prompt history, newest last. Removes blanks and consecutive duplicates.
 */
export function buildPromptHistory(prompts: readonly string[]): string[] {
  const history: string[] = [];
  for (const raw of prompts) {
    const prompt = raw.trim();
    if (!prompt || history[history.length - 1] === prompt) continue;
    history.push(prompt);
  }
  return history;
}

/**
 * Step through history like a shell. `index` is null while editing a fresh draft.
 * Returns the new index and the text to show (the saved draft when stepping past the newest).
 */
export function stepHistory(
  history: readonly string[],
  index: number | null,
  direction: 'older' | 'newer',
  draft: string
): { index: number | null; text: string } | null {
  if (history.length === 0) return null;
  if (direction === 'older') {
    const next = index === null ? history.length - 1 : index - 1;
    if (next < 0) return null;
    return { index: next, text: history[next] };
  }
  if (index === null) return null;
  const next = index + 1;
  if (next >= history.length) return { index: null, text: draft };
  return { index: next, text: history[next] };
}

/** True when the caret is on the first line (Up should recall history, not move the caret). */
export function isCaretOnFirstLine(text: string, caret: number): boolean {
  return !text.slice(0, caret).includes('\n');
}

/** True when the caret is on the last line. */
export function isCaretOnLastLine(text: string, caret: number): boolean {
  return !text.slice(caret).includes('\n');
}
