/**
 * Which items inside a Claude response start open, from the display settings.
 *
 * Per-tab UI state stores the items the user toggled away from their default,
 * so an item is open when its default and its toggle disagree.
 */

import type { AIGroupDisplayItem } from '@renderer/types/groups';
import type { AppConfig } from '@shared/types/notifications';

/** Tools listed by name in Settings. Any other tool (MCP tools included) falls under OTHER_TOOLS. */
export const KNOWN_TOOLS = [
  'Bash',
  'Read',
  'Edit',
  'Write',
  'Grep',
  'Glob',
  'WebFetch',
  'WebSearch',
  'TodoWrite',
] as const;

/** Entry in `display.expandTools` meaning "every tool not in KNOWN_TOOLS". */
export const OTHER_TOOLS = 'other';

export interface DisplayItemDefaults {
  output: boolean;
  thinking: boolean;
  subagent: boolean;
  /** Tool names (and possibly OTHER_TOOLS) whose calls start open */
  tools: ReadonlySet<string>;
}

export const ALL_CLOSED: DisplayItemDefaults = {
  output: false,
  thinking: false,
  subagent: false,
  tools: new Set(),
};

export function getDisplayItemDefaults(
  display: Partial<AppConfig['display']> | null | undefined
): DisplayItemDefaults {
  return {
    output: display?.expandOutput ?? false,
    thinking: display?.expandThinking ?? false,
    subagent: display?.expandSubagents ?? false,
    tools: new Set(display?.expandTools ?? []),
  };
}

const KNOWN_TOOL_SET: ReadonlySet<string> = new Set(KNOWN_TOOLS);

export function isToolOpenByDefault(toolName: string, defaults: DisplayItemDefaults): boolean {
  return KNOWN_TOOL_SET.has(toolName)
    ? defaults.tools.has(toolName)
    : defaults.tools.has(OTHER_TOOLS);
}

export function isOpenByDefault(
  item: AIGroupDisplayItem | undefined,
  defaults: DisplayItemDefaults
): boolean {
  switch (item?.type) {
    case 'output':
      return defaults.output;
    case 'thinking':
      return defaults.thinking;
    case 'subagent':
      return defaults.subagent;
    case 'tool':
      return isToolOpenByDefault(item.tool.name, defaults);
    default:
      return false;
  }
}

/**
 * Default for an item key built by DisplayItemList. Every key ends with the
 * item's index in the list (`output-3`, `tool-<id>-5`, ...).
 */
export function isKeyOpenByDefault(
  itemKey: string,
  items: readonly AIGroupDisplayItem[],
  defaults: DisplayItemDefaults
): boolean {
  const index = Number(itemKey.slice(itemKey.lastIndexOf('-') + 1));
  return Number.isInteger(index) && isOpenByDefault(items[index], defaults);
}

export function isDisplayItemOpen(
  itemKey: string,
  item: AIGroupDisplayItem,
  toggled: ReadonlySet<string>,
  defaults: DisplayItemDefaults
): boolean {
  return isOpenByDefault(item, defaults) !== toggled.has(itemKey);
}
