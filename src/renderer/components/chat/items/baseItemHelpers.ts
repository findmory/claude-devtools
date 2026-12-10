/**
 * Helper functions for BaseItem component.
 * Extracted to a separate file to comply with react-refresh/only-export-components.
 */

import { formatTokens } from '@shared/utils/tokenFormatting';
import {
  Bot,
  FilePen,
  FileText,
  Globe,
  ListTodo,
  type LucideIcon,
  Plug,
  Search,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';

import type { ItemStatus } from './BaseItem';

// Re-export for backwards compatibility
export { formatTokens };

/**
 * Formats duration in milliseconds to a human-readable string.
 */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) return '...';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Truncates text to a maximum length with ellipsis.
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + '...';
}

/**
 * Get background color for status dot.
 * Returns CSS value (hex for semantic colors, CSS variable for neutral).
 */
export function getStatusDotColor(status: ItemStatus): string {
  const colors: Record<ItemStatus, string> = {
    ok: '#22c55e', // green-500 - semantic success
    error: '#ef4444', // red-500 - semantic error
    pending: '#eab308', // yellow-500 - semantic pending
    orphaned: 'var(--tool-item-muted)', // theme-aware neutral
  };
  return colors[status];
}

// =============================================================================
// Item accents (color + icon per tool kind)
// =============================================================================

export type ItemAccentKind =
  | 'bash'
  | 'file'
  | 'search'
  | 'web'
  | 'agent'
  | 'mcp'
  | 'skill'
  | 'task'
  | 'other';

export interface ItemAccent {
  kind: ItemAccentKind;
  /** CSS color value (theme-aware variable) */
  color: string;
  icon: LucideIcon;
}

const TOOL_KINDS: Record<string, ItemAccentKind> = {
  Bash: 'bash',
  BashOutput: 'bash',
  KillShell: 'bash',
  KillBash: 'bash',
  PowerShell: 'bash',
  Read: 'file',
  Edit: 'file',
  MultiEdit: 'file',
  Write: 'file',
  NotebookEdit: 'file',
  NotebookRead: 'file',
  Grep: 'search',
  Glob: 'search',
  LS: 'search',
  WebFetch: 'web',
  WebSearch: 'web',
  Task: 'agent',
  Agent: 'agent',
  Skill: 'skill',
  SlashCommand: 'skill',
  TodoWrite: 'task',
  TaskCreate: 'task',
  TaskUpdate: 'task',
  TaskList: 'task',
  TaskGet: 'task',
};

const KIND_ACCENTS: Record<ItemAccentKind, Omit<ItemAccent, 'kind'>> = {
  bash: { color: 'var(--item-accent-bash)', icon: Terminal },
  file: { color: 'var(--item-accent-file)', icon: FileText },
  search: { color: 'var(--item-accent-search)', icon: Search },
  web: { color: 'var(--item-accent-web)', icon: Globe },
  agent: { color: 'var(--item-accent-agent)', icon: Bot },
  mcp: { color: 'var(--item-accent-mcp)', icon: Plug },
  skill: { color: 'var(--item-accent-skill)', icon: Sparkles },
  task: { color: 'var(--item-accent-task)', icon: ListTodo },
  other: { color: 'var(--tool-item-muted)', icon: Wrench },
};

/**
 * Pick the accent color and icon for a tool so different kinds of work
 * (shell, file edits, search, agents...) are easy to tell apart.
 */
export function getToolAccent(toolName: string): ItemAccent {
  let kind: ItemAccentKind = TOOL_KINDS[toolName] ?? 'other';
  if (kind === 'other' && toolName.startsWith('mcp__')) kind = 'mcp';
  const accent = KIND_ACCENTS[kind];
  // File-changing tools get a pen icon; reads keep the document icon
  if (kind === 'file' && toolName !== 'Read' && toolName !== 'NotebookRead') {
    return { kind, color: accent.color, icon: FilePen };
  }
  return { kind, ...accent };
}
