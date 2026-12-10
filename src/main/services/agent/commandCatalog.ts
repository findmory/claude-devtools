/**
 * Slash commands for the composer's `/` menu.
 *
 * The list comes from Claude Code itself (`Query.supportedCommands()`), so it
 * includes the user's skills, custom and plugin commands, and built-ins. In
 * headless mode built-ins like /model, /context and /mcp print text that is
 * saved to the session JSONL, so nearly everything can be sent as prompt text.
 */

import type { SlashCommand } from '@anthropic-ai/claude-agent-sdk';
import type { AgentCommand } from '@shared/types/api';

/**
 * Commands that don't work from the app and need the terminal.
 * - clear: starts a new conversation the app's tab would not follow
 */
const TERMINAL_ONLY = new Set(['clear']);

/** Internal or retired commands that should never be offered. */
function isHidden(cmd: SlashCommand): boolean {
  return (
    cmd.name.startsWith('_') ||
    cmd.name === 'workflow-launch-exec' ||
    cmd.description.trim().toLowerCase().startsWith('(removed)') ||
    /^renamed to /i.test(cmd.description.trim())
  );
}

/** Normalize Claude Code's command list for the menu: drop hidden rows, sort by name. */
export function toAgentCommands(raw: readonly SlashCommand[]): AgentCommand[] {
  const seen = new Set<string>();
  const result: AgentCommand[] = [];
  for (const cmd of raw) {
    if (isHidden(cmd) || seen.has(cmd.name)) continue;
    seen.add(cmd.name);
    result.push({
      name: cmd.name,
      description: cmd.description,
      argumentHint: cmd.argumentHint || undefined,
      aliases: cmd.aliases?.length ? cmd.aliases : undefined,
      builtin: cmd.builtin === true,
      terminalOnly: TERMINAL_ONLY.has(cmd.name),
    });
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}
