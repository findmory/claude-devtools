/**
 * useComposerMenu - Data and selection for the composer's `/` and `@` menus.
 *
 * Commands are fetched from Claude Code the first time `/` is typed (the main
 * process caches them per working directory). Files are searched as the user
 * types after `@`, debounced.
 */

import { useEffect, useMemo, useState } from 'react';

import { api } from '@renderer/api';
import { type ComposerTrigger, filterCommands } from '@renderer/utils/composerInput';

import type { ComposerMenuItem } from './ComposerMenu';
import type { AgentCommand, AgentFileMatch } from '@shared/types/api';

const FILE_SEARCH_DEBOUNCE_MS = 80;
const MAX_COMMAND_ROWS = 60;

/** Pseudo-command at the end of the `/` menu that hands the session to the terminal. */
export const OPEN_IN_TERMINAL_KEY = 'action:open-in-terminal';

export type ComposerMenuEntry =
  | { kind: 'command'; command: AgentCommand }
  | { kind: 'file'; match: AgentFileMatch }
  | { kind: 'terminal' };

export interface ComposerMenuState {
  open: boolean;
  title: string;
  items: ComposerMenuItem[];
  entries: ComposerMenuEntry[];
  loading: boolean;
  error: string | null;
  emptyText: string;
}

const CLOSED: ComposerMenuState = {
  open: false,
  title: '',
  items: [],
  entries: [],
  loading: false,
  error: null,
  emptyText: '',
};

export function useComposerMenu(
  sessionId: string,
  cwd: string,
  trigger: ComposerTrigger | null
): ComposerMenuState {
  const [commands, setCommands] = useState<AgentCommand[] | null>(null);
  const [commandsError, setCommandsError] = useState<string | null>(null);
  const [fileMatches, setFileMatches] = useState<AgentFileMatch[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);

  const wantsCommands = trigger?.kind === 'slash';
  const mentionQuery = trigger?.kind === 'mention' ? trigger.query : null;

  // Load commands once per composer, on first `/`
  useEffect(() => {
    if (!wantsCommands || commands || commandsError || !api.agent) return;
    let cancelled = false;
    api.agent
      .getCommands(sessionId, cwd)
      .then((list) => {
        if (!cancelled) setCommands(list);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setCommandsError(error instanceof Error ? error.message : 'Could not load commands');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [wantsCommands, commands, commandsError, sessionId, cwd]);

  // Search files as the mention query changes
  useEffect(() => {
    if (mentionQuery === null || !api.agent) return;
    const agent = api.agent;
    let cancelled = false;
    const timer = setTimeout(() => {
      setFilesLoading(true);
      agent
        .searchFiles(cwd, mentionQuery)
        .then((matches) => {
          if (cancelled) return;
          setFileMatches(matches);
          setFilesError(null);
        })
        .catch((error: unknown) => {
          if (!cancelled) setFilesError(error instanceof Error ? error.message : 'Search failed');
        })
        .finally(() => {
          if (!cancelled) setFilesLoading(false);
        });
    }, FILE_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mentionQuery, cwd]);

  return useMemo((): ComposerMenuState => {
    if (trigger?.kind === 'slash') {
      const matches = commands
        ? filterCommands(commands, trigger.query).slice(0, MAX_COMMAND_ROWS)
        : [];
      const entries: ComposerMenuEntry[] = matches.map((command) => ({ kind: 'command', command }));
      const items: ComposerMenuItem[] = matches.map((cmd) => ({
        key: `cmd:${cmd.name}`,
        label: `/${cmd.name}`,
        hint: cmd.argumentHint,
        detail: cmd.description,
        icon: cmd.terminalOnly ? 'terminal' : 'command',
        badge: cmd.terminalOnly ? 'Terminal' : undefined,
      }));
      if (commands) {
        entries.push({ kind: 'terminal' });
        items.push({
          key: OPEN_IN_TERMINAL_KEY,
          label: 'Open in Terminal',
          detail: 'Continue this session in your terminal, for anything the app can’t do',
          icon: 'terminal',
        });
      }
      return {
        open: true,
        title: 'Commands',
        items,
        entries,
        loading: !commands && !commandsError,
        error: commandsError,
        emptyText: 'No matching commands',
      };
    }
    if (trigger?.kind === 'mention') {
      return {
        open: true,
        title: 'Files and folders',
        items: fileMatches.map((m) => ({
          key: `file:${m.path}`,
          label: m.isDir ? `${m.path}/` : m.path,
          icon: m.isDir ? 'folder' : 'file',
        })),
        entries: fileMatches.map((match) => ({ kind: 'file', match })),
        loading: filesLoading,
        error: filesError,
        emptyText: 'No matching files',
      };
    }
    return CLOSED;
  }, [trigger, commands, commandsError, fileMatches, filesLoading, filesError]);
}
