/**
 * Agent slice - per-session state for driving Claude Code from the app.
 *
 * Holds, per session ID:
 *  - run status from the main process (idle / running / error, running elsewhere)
 *  - pending permission requests
 *  - prompts sent but not yet visible in the session JSONL (pending bubbles)
 *  - attention flags for tab badges (needs approval / finished while unseen)
 *  - plugin panes the session's plugins have open (e.g. /git), and a revision
 *    bumped whenever a plugin redraws so open panes refetch their trees
 *
 * Main-process events are wired up once in `initializeAgentListeners()` (store/index.ts).
 */

import { api } from '@renderer/api';

import { pluginSectionKey } from './uiSlice';

import type { AppState } from '../types';
import type {
  AgentImageAttachment,
  AgentPermissionDecision,
  AgentPermissionMode,
  AgentPermissionRequest,
  AgentPromptInput,
  AgentSessionStatus,
  PluginPane,
  PluginPanesState,
} from '@shared/types/api';
import type { StateCreator } from 'zustand';

export interface PendingPrompt {
  id: string;
  text: string;
  /** data: URLs of attached images, for the bubble's thumbnails */
  imageUrls: string[];
  /** ms since epoch when the prompt was sent */
  sentAt: number;
}

/** An image attached to a queued prompt; same shape as the composer's ComposerImage. */
export interface QueuedImage extends AgentImageAttachment {
  id: string;
  /** data: URL for the thumbnail */
  url: string;
  name: string;
}

/** A prompt waiting to be sent after the current run finishes. */
export interface QueuedPrompt {
  id: string;
  text: string;
  images: QueuedImage[];
}

export type AgentAttention = 'approval' | 'finished' | null;

export interface AgentSessionState {
  status: AgentSessionStatus;
  permissions: AgentPermissionRequest[];
  pendingPrompts: PendingPrompt[];
  attention: AgentAttention;
  /** Error from the last send attempt (cleared on the next send) */
  sendError: string | null;
  pluginPanes: PluginPane[];
  shownPluginPaneId: string | null;
  /** Bumped when a plugin redraws; panes refetch their tree when it changes */
  pluginRevision: number;
  /** Prompts waiting for the current run to finish, sent one per finished run */
  queuedPrompts: QueuedPrompt[];
  /** Set after an error, an interrupt or a failed send; nothing drains until Resume */
  queuePaused: boolean;
  /** True while the queue is sending its next prompt (stops a double send) */
  queueDraining: boolean;
  /** Set by agentInterrupt so the next idle is known to be an interrupt, not a clean finish */
  interruptRequested: boolean;
  /** Last cwd a prompt was sent or queued with; used when draining */
  lastCwd: string | null;
}

export interface AgentSlice {
  agentSessions: Record<string, AgentSessionState | undefined>;

  agentLoadState: (sessionId: string, cwd?: string) => Promise<void>;
  agentSendPrompt: (sessionId: string, cwd: string, input: AgentPromptInput) => Promise<boolean>;
  /** Hand the session to `claude --resume` in the user's terminal */
  agentOpenInTerminal: (sessionId: string, cwd: string, prompt?: string) => Promise<void>;
  agentInterrupt: (sessionId: string) => Promise<void>;
  agentRespondPermission: (
    sessionId: string,
    requestId: string,
    decision: AgentPermissionDecision
  ) => Promise<void>;
  /** Returns false (and sets sendError) when the CLI refuses the mode */
  agentSetPermissionMode: (
    sessionId: string,
    cwd: string,
    mode: AgentPermissionMode
  ) => Promise<boolean>;
  agentSetModel: (sessionId: string, cwd: string, model: string | null) => Promise<void>;
  /** Show an error under the composer (cleared on the next send) */
  agentSetError: (sessionId: string, error: string | null) => void;
  agentClearAttention: (sessionId: string) => void;
  /** Drop pending bubbles that have appeared in the JSONL (see reconcilePendingPrompts) */
  agentReconcilePending: (sessionId: string, userMessageTimes: number[]) => void;
  /** Queue a prompt to send after the current run finishes */
  agentQueuePrompt: (
    sessionId: string,
    cwd: string,
    prompt: { text: string; images: QueuedImage[] }
  ) => void;
  agentRemoveQueued: (sessionId: string, id: string) => void;
  agentMoveQueued: (sessionId: string, id: string, direction: 'up' | 'down') => void;
  /** Empty the queue and unpause it */
  agentClearQueue: (sessionId: string) => void;
  /** Send a queued prompt now, into the running turn if there is one */
  agentSendQueuedNow: (sessionId: string, cwd: string, id: string) => Promise<void>;
  /** Unpause the queue and send the next prompt if the session is idle */
  agentResumeQueue: (sessionId: string, cwd: string) => void;

  // Event handlers (called from initializeAgentListeners)
  agentHandleStatus: (status: AgentSessionStatus) => void;
  agentHandlePermission: (request: AgentPermissionRequest) => void;
  agentHandlePermissionResolved: (sessionId: string, requestId: string) => void;
  agentSetAttention: (sessionId: string, attention: AgentAttention) => void;
  agentHandlePluginPanes: (state: PluginPanesState) => void;
  agentHandlePluginInvalidate: (sessionId: string) => void;
}

/** Allowance for clock and write timing between sending a prompt and the JSONL timestamp. */
const PENDING_MATCH_SLACK_MS = 2000;

/** How long a pending bubble may outlive its finished run before it is dropped. */
const PENDING_GRACE_MS = 5000;

/**
 * Remove pending prompts that have shown up as real user messages.
 *
 * Matching is by time, not text: slash commands, @ mentions and images are
 * stored differently from what was typed. Each user message at or after a
 * pending prompt's send time (minus slack) consumes the oldest pending prompt.
 */
export function reconcilePendingPrompts(
  pending: PendingPrompt[],
  userMessageTimes: number[]
): PendingPrompt[] {
  if (pending.length === 0) return pending;
  const oldestSentAt = pending[0].sentAt - PENDING_MATCH_SLACK_MS;
  const arrived = userMessageTimes.filter((t) => t >= oldestSentAt).length;
  return arrived > 0 ? pending.slice(arrived) : pending;
}

/**
 * What a session's status dot shows (tab and session list):
 *  - waiting: Claude is blocked on you (question, plan or tool approval) → solid orange
 *  - working: Claude is running here, or the session file shows a turn in progress
 *    elsewhere (e.g. a terminal) → blinking green
 *  - finished: a run ended while the tab was not visible → solid green (tabs only)
 * Waiting wins over working because the run stays "running" while it waits.
 */
export type AgentActivity = 'waiting' | 'working' | 'finished' | null;

export function getAgentActivity(
  agent: AgentSessionState | undefined,
  /** The session file shows a turn in progress (e.g. Claude running in a terminal) */
  fileOngoing = false
): AgentActivity {
  if (agent && (agent.attention === 'approval' || agent.permissions.length > 0)) return 'waiting';
  if (agent?.status.state === 'running' || fileOngoing) return 'working';
  if (agent?.attention === 'finished') return 'finished';
  return null;
}

function emptySession(sessionId: string): AgentSessionState {
  return {
    status: { sessionId, state: 'idle' },
    permissions: [],
    pendingPrompts: [],
    attention: null,
    sendError: null,
    pluginPanes: [],
    shownPluginPaneId: null,
    pluginRevision: 0,
    queuedPrompts: [],
    queuePaused: false,
    queueDraining: false,
    interruptRequested: false,
    lastCwd: null,
  };
}

/** The pane to show: the CLI's pick, else the first open one. */
export function pickShownPane(state: PluginPanesState): string | null {
  if (state.shownId && state.panes.some((p) => p.id === state.shownId)) return state.shownId;
  return state.panes[0]?.id ?? null;
}

let pendingCounter = 0;
let queuedCounter = 0;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toPromptInput(item: QueuedPrompt): AgentPromptInput {
  return {
    text: item.text,
    images: item.images.map(({ mediaType, data }) => ({ mediaType, data })),
  };
}

export const createAgentSlice: StateCreator<AppState, [], [], AgentSlice> = (set, get) => {
  const update = (sessionId: string, fn: (s: AgentSessionState) => AgentSessionState): void => {
    set((state) => ({
      agentSessions: {
        ...state.agentSessions,
        [sessionId]: fn(state.agentSessions[sessionId] ?? emptySession(sessionId)),
      },
    }));
  };

  /** Send the first queued prompt if the session is idle and the queue may run. */
  const drainNext = async (sessionId: string): Promise<void> => {
    const s = get().agentSessions[sessionId];
    if (
      !s ||
      s.queuedPrompts.length === 0 ||
      !s.lastCwd ||
      s.queuePaused ||
      s.queueDraining ||
      s.status.state === 'running' ||
      s.status.runningElsewhere
    ) {
      return;
    }
    const [item] = s.queuedPrompts;
    const cwd = s.lastCwd;
    update(sessionId, (x) => ({
      ...x,
      queueDraining: true,
      queuedPrompts: x.queuedPrompts.filter((p) => p.id !== item.id),
    }));
    const ok = await get().agentSendPrompt(sessionId, cwd, toPromptInput(item));
    update(sessionId, (x) =>
      ok
        ? {
            ...x,
            queueDraining: false,
            queuePaused: x.queuedPrompts.length > 0 && x.queuePaused,
          }
        : {
            ...x,
            queueDraining: false,
            queuePaused: true,
            queuedPrompts: [item, ...x.queuedPrompts],
          }
    );
  };

  return {
    agentSessions: {},

    agentLoadState: async (sessionId, cwd) => {
      const agent = api.agent;
      if (!agent) return;
      try {
        const { status, permissions, pluginPanes } = await agent.getState(sessionId, cwd);
        update(sessionId, (s) => ({
          ...s,
          status,
          permissions,
          pluginPanes: pluginPanes.panes,
          shownPluginPaneId: pickShownPane(pluginPanes),
        }));
      } catch {
        // Main process unavailable; keep defaults.
      }
    },

    agentSendPrompt: async (sessionId, cwd, input) => {
      const agent = api.agent;
      if (!agent) return false;
      const prompt: PendingPrompt = {
        id: `pending-${++pendingCounter}`,
        text: input.text,
        imageUrls: (input.images ?? []).map((img) => `data:${img.mediaType};base64,${img.data}`),
        sentAt: Date.now(),
      };
      update(sessionId, (s) => ({
        ...s,
        pendingPrompts: [...s.pendingPrompts, prompt],
        sendError: null,
        lastCwd: cwd,
        interruptRequested: false,
      }));
      try {
        await agent.sendPrompt(sessionId, cwd, input);
        return true;
      } catch (error) {
        update(sessionId, (s) => ({
          ...s,
          pendingPrompts: s.pendingPrompts.filter((p) => p.id !== prompt.id),
          sendError: error instanceof Error ? error.message : String(error),
        }));
        return false;
      }
    },

    agentOpenInTerminal: async (sessionId, cwd, prompt) => {
      const agent = api.agent;
      if (!agent) return;
      try {
        update(sessionId, (s) => ({ ...s, sendError: null }));
        await agent.openInTerminal(sessionId, cwd, prompt);
      } catch (error) {
        update(sessionId, (s) => ({
          ...s,
          sendError: error instanceof Error ? error.message : String(error),
        }));
      }
    },

    agentInterrupt: async (sessionId) => {
      update(sessionId, (s) => ({ ...s, interruptRequested: true }));
      await api.agent?.interrupt(sessionId);
    },

    agentRespondPermission: async (sessionId, requestId, decision) => {
      try {
        await api.agent?.respondPermission(requestId, decision);
        // The resolved event also removes it; do it now so the card closes at once.
        get().agentHandlePermissionResolved(sessionId, requestId);
      } catch (error) {
        update(sessionId, (s) => ({ ...s, sendError: errorMessage(error) }));
      }
    },

    agentSetPermissionMode: async (sessionId, cwd, mode) => {
      const agent = api.agent;
      if (!agent) return false;
      try {
        await agent.setPermissionMode(sessionId, cwd, mode);
        update(sessionId, (s) => ({ ...s, sendError: null }));
        return true;
      } catch (error) {
        update(sessionId, (s) => ({ ...s, sendError: errorMessage(error) }));
        return false;
      }
    },

    agentSetModel: async (sessionId, cwd, model) => {
      try {
        await api.agent?.setModel(sessionId, cwd, model);
        update(sessionId, (s) => ({ ...s, sendError: null }));
      } catch (error) {
        update(sessionId, (s) => ({ ...s, sendError: errorMessage(error) }));
      }
    },

    agentSetError: (sessionId, error) => {
      update(sessionId, (s) => ({ ...s, sendError: error }));
    },

    agentClearAttention: (sessionId) => {
      const current = get().agentSessions[sessionId];
      // Approval stays flagged until the request is answered.
      if (current?.attention !== 'finished') return;
      update(sessionId, (s) => ({ ...s, attention: null }));
    },

    agentReconcilePending: (sessionId, userMessageTimes) => {
      const current = get().agentSessions[sessionId];
      if (!current || current.pendingPrompts.length === 0) return;
      const next = reconcilePendingPrompts(current.pendingPrompts, userMessageTimes);
      if (next !== current.pendingPrompts) {
        update(sessionId, (s) => ({ ...s, pendingPrompts: next }));
      }
    },

    agentQueuePrompt: (sessionId, cwd, prompt) => {
      const item: QueuedPrompt = {
        id: `queued-${++queuedCounter}`,
        text: prompt.text,
        images: prompt.images,
      };
      update(sessionId, (s) => ({ ...s, lastCwd: cwd, queuedPrompts: [...s.queuedPrompts, item] }));
      // The run may have finished between the composer's check and this call.
      void drainNext(sessionId);
    },

    agentRemoveQueued: (sessionId, id) => {
      update(sessionId, (s) => {
        const queuedPrompts = s.queuedPrompts.filter((p) => p.id !== id);
        return { ...s, queuedPrompts, queuePaused: queuedPrompts.length > 0 && s.queuePaused };
      });
    },

    agentMoveQueued: (sessionId, id, direction) => {
      update(sessionId, (s) => {
        const from = s.queuedPrompts.findIndex((p) => p.id === id);
        const to = direction === 'up' ? from - 1 : from + 1;
        if (from < 0 || to < 0 || to >= s.queuedPrompts.length) return s;
        const next = [...s.queuedPrompts];
        [next[from], next[to]] = [next[to], next[from]];
        return { ...s, queuedPrompts: next };
      });
    },

    agentClearQueue: (sessionId) => {
      update(sessionId, (s) => ({ ...s, queuedPrompts: [], queuePaused: false }));
    },

    agentSendQueuedNow: async (sessionId, cwd, id) => {
      const s = get().agentSessions[sessionId];
      const index = s?.queuedPrompts.findIndex((p) => p.id === id) ?? -1;
      if (!s || index < 0) return;
      const item = s.queuedPrompts[index];
      update(sessionId, (x) => ({
        ...x,
        queuedPrompts: x.queuedPrompts.filter((p) => p.id !== id),
      }));
      const ok = await get().agentSendPrompt(sessionId, cwd, toPromptInput(item));
      update(sessionId, (x) => {
        if (ok) {
          return { ...x, queuePaused: x.queuedPrompts.length > 0 && x.queuePaused };
        }
        const next = [...x.queuedPrompts];
        next.splice(Math.min(index, next.length), 0, item);
        return { ...x, queuedPrompts: next, queuePaused: true };
      });
    },

    agentResumeQueue: (sessionId, cwd) => {
      update(sessionId, (s) => ({ ...s, queuePaused: false, lastCwd: cwd }));
      void drainNext(sessionId);
    },

    agentHandleStatus: (status) => {
      const { sessionId } = status;
      const prev = get().agentSessions[sessionId];
      const finished = prev?.status.state === 'running' && status.state === 'idle';
      // An error, or the idle that follows an interrupt, pauses a non-empty queue.
      const halted = status.state === 'error' || (finished && !!prev?.interruptRequested);
      update(sessionId, (s) => ({
        ...s,
        status,
        pendingPrompts: status.state === 'error' ? [] : s.pendingPrompts,
        ...(halted
          ? { interruptRequested: false, queuePaused: s.queuePaused || s.queuedPrompts.length > 0 }
          : {}),
      }));
      if (status.state === 'idle') {
        // Normally the file watcher reconciles pending bubbles within a second. If a prompt
        // never reached the JSONL (e.g. the process died), drop its bubble after a grace period.
        const cutoff = Date.now();
        setTimeout(() => {
          const current = get().agentSessions[sessionId];
          if (!current || current.status.state === 'running') return;
          const remaining = current.pendingPrompts.filter((p) => p.sentAt >= cutoff);
          if (remaining.length !== current.pendingPrompts.length) {
            update(sessionId, (s) => ({ ...s, pendingPrompts: remaining }));
          }
        }, PENDING_GRACE_MS);
      }
      // After the grace block. The drained prompt's bubble is created in this same tick, so
      // its sentAt can equal the cutoff; the grace filter keeps bubbles with sentAt >= cutoff.
      if (finished && !halted) void drainNext(sessionId);
    },

    agentHandlePermission: (request) => {
      update(request.sessionId, (s) =>
        s.permissions.some((p) => p.requestId === request.requestId)
          ? s
          : { ...s, permissions: [...s.permissions, request] }
      );
    },

    agentHandlePermissionResolved: (sessionId, requestId) => {
      update(sessionId, (s) => {
        const permissions = s.permissions.filter((p) => p.requestId !== requestId);
        return {
          ...s,
          permissions,
          attention: s.attention === 'approval' && permissions.length === 0 ? null : s.attention,
        };
      });
    },

    agentSetAttention: (sessionId, attention) => {
      update(sessionId, (s) => ({ ...s, attention }));
    },

    agentHandlePluginPanes: (paneState) => {
      // A pane that just opened (or was just asked for again) must be seen:
      // unfold its section in the right panel and show the panel.
      const prev = get().agentSessions[paneState.sessionId];
      const prevIds = new Set((prev?.pluginPanes ?? []).map((p) => p.id));
      const reveal = paneState.panes.filter((p) => !prevIds.has(p.id)).map((p) => p.id);
      // A close also moves the shown pane; that is not a request to see it.
      const closed = paneState.panes.length < (prev?.pluginPanes.length ?? 0);
      const shown = pickShownPane(paneState);
      if (
        !closed &&
        shown &&
        shown !== (prev?.shownPluginPaneId ?? null) &&
        !reveal.includes(shown)
      ) {
        reveal.push(shown);
      }
      if (reveal.length > 0) get().revealRightPanelSections(reveal.map(pluginSectionKey));

      update(paneState.sessionId, (s) => ({
        ...s,
        pluginPanes: paneState.panes,
        shownPluginPaneId: pickShownPane(paneState),
        pluginRevision: s.pluginRevision + 1,
      }));
    },

    agentHandlePluginInvalidate: (sessionId) => {
      update(sessionId, (s) => ({ ...s, pluginRevision: s.pluginRevision + 1 }));
    },
  };
};
