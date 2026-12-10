/**
 * PromptComposer - Send prompts to the open session from inside the app.
 *
 * Prompts go to the main process, which resumes the session with the Claude
 * Agent SDK. Claude's replies are not rendered here: the CLI appends them to
 * the session JSONL and the chat history above updates through the existing
 * file watcher. State lives in the agent store slice so tab badges, pending
 * bubbles and notifications share it.
 *
 * Layout rules (to keep the chat from jumping):
 * - Permission cards float above the composer, over the bottom of the chat.
 *   Their height is published as `--composer-overlay` on the session tab root
 *   so the chat can pad its content and keep the last message visible.
 * - Status, Stop and send share one fixed-height row; the composer only grows
 *   when the user types multiple lines.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';
import { useStore } from '@renderer/store';
import { ArrowUp, Loader2, MonitorX, ShieldQuestion, Square } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import type { AgentSessionState } from '@renderer/store/slices/agentSlice';

interface PromptComposerProps {
  sessionId: string;
  /** Working directory the session was recorded in */
  cwd: string;
}

const MAX_TEXTAREA_HEIGHT = 200;
const OVERLAY_VAR = '--composer-overlay';

const EMPTY_STATE: Omit<AgentSessionState, 'status'> = {
  permissions: [],
  pendingPrompts: [],
  attention: null,
  sendError: null,
};

export const PromptComposer = ({
  sessionId,
  cwd,
}: Readonly<PromptComposerProps>): React.JSX.Element | null => {
  const agentAvailable = !!api.agent;
  const session = useStore((s) => s.agentSessions[sessionId]);
  const { agentLoadState, agentSendPrompt, agentInterrupt, agentRespondPermission } = useStore(
    useShallow((s) => ({
      agentLoadState: s.agentLoadState,
      agentSendPrompt: s.agentSendPrompt,
      agentInterrupt: s.agentInterrupt,
      agentRespondPermission: s.agentRespondPermission,
    }))
  );

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const status = session?.status ?? { sessionId, state: 'idle' as const };
  const { permissions, sendError } = session ?? EMPTY_STATE;
  const isRunning = status.state === 'running';
  const runningElsewhere = !!status.runningElsewhere;

  useEffect(() => {
    void agentLoadState(sessionId);
  }, [agentLoadState, sessionId]);

  // Auto-grow the textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [text]);

  // Publish the floating card stack's height so the chat can pad for it
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const root = overlay?.closest<HTMLElement>('[data-session-tab-root]');
    if (!overlay || !root) return;
    const publish = (): void => root.style.setProperty(OVERLAY_VAR, `${overlay.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(overlay);
    return () => {
      observer.disconnect();
      root.style.removeProperty(OVERLAY_VAR);
    };
  }, []);

  const send = useCallback(async () => {
    const prompt = text.trim();
    if (!prompt || isRunning || sending || runningElsewhere) return;
    setSending(true);
    setText('');
    const ok = await agentSendPrompt(sessionId, cwd, prompt);
    if (!ok) setText(prompt);
    setSending(false);
  }, [text, isRunning, sending, runningElsewhere, agentSendPrompt, sessionId, cwd]);

  if (!agentAvailable) return null;

  const error = sendError ?? (isRunning ? undefined : status.error);
  const statusText = isRunning
    ? permissions.length > 0
      ? 'Waiting for your approval…'
      : 'Claude is working…'
    : error;

  return (
    <div className="relative shrink-0 border-t border-border bg-surface px-4 pb-3 pt-2">
      {/* Floating card stack: sits over the bottom of the chat instead of pushing it */}
      <div
        ref={overlayRef}
        className="pointer-events-none absolute inset-x-0 bottom-full z-20 px-4 pb-2"
      >
        <div className="pointer-events-auto mx-auto flex max-h-[50vh] max-w-4xl flex-col gap-2 overflow-y-auto">
          {permissions.map((req) => (
            <div
              key={req.requestId}
              className="rounded-lg border border-border-emphasis bg-surface-raised p-3 text-sm shadow-lg"
            >
              <div className="flex items-start gap-2">
                <ShieldQuestion className="mt-0.5 size-4 shrink-0 text-text-secondary" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-text">{req.title}</div>
                  {req.description && (
                    <div className="mt-0.5 text-xs text-text-secondary">{req.description}</div>
                  )}
                  {req.detail && (
                    <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-surface px-2 py-1 font-mono text-xs text-text-secondary">
                      {req.detail}
                    </pre>
                  )}
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button
                  onClick={() => void agentRespondPermission(sessionId, req.requestId, false)}
                  className="rounded-md border border-border px-3 py-1 text-xs text-text-secondary transition-colors hover:bg-surface hover:text-text"
                >
                  Deny
                </button>
                <button
                  onClick={() => void agentRespondPermission(sessionId, req.requestId, true)}
                  className="rounded-md bg-text px-3 py-1 text-xs font-medium text-surface transition-opacity hover:opacity-90"
                >
                  Allow
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto flex max-w-4xl flex-col gap-1.5">
        {runningElsewhere ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2.5 text-xs text-text-secondary">
            <MonitorX className="size-4 shrink-0" />
            <span>
              This session is open in another Claude Code process, such as a terminal. Close it
              there to continue here.
            </span>
          </div>
        ) : (
          <div className="flex items-end gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 focus-within:border-border-emphasis">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              placeholder={isRunning ? 'Claude is working…' : 'Message Claude in this session'}
              className="max-h-[200px] min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-6 text-text placeholder:text-text-muted focus:outline-none"
            />
            {isRunning ? (
              <button
                onClick={() => void agentInterrupt(sessionId)}
                title="Stop"
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-text text-surface transition-opacity hover:opacity-90"
              >
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button
                onClick={() => void send()}
                disabled={!text.trim() || sending}
                title="Send (Enter)"
                className="flex size-7 shrink-0 items-center justify-center rounded-md bg-text text-surface transition-opacity hover:opacity-90 disabled:opacity-30"
              >
                {sending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <ArrowUp className="size-4" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Fixed-height status row: never changes the composer's height */}
        <div className="flex h-4 items-center gap-2 px-1 text-xs">
          {isRunning && <Loader2 className="size-3 shrink-0 animate-spin text-text-secondary" />}
          {statusText && (
            <span className={`truncate ${isRunning ? 'text-text-secondary' : 'text-red-400'}`}>
              {statusText}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
