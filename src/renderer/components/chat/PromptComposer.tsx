/**
 * PromptComposer - Send prompts to the open session from inside the app (POC).
 *
 * Prompts go to the main process, which resumes the session with the Claude
 * Agent SDK. Claude's replies are not rendered here: the CLI appends them to
 * the session JSONL and the chat history above updates through the existing
 * file watcher. This component only handles input, run status, Stop, and
 * permission prompts.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@renderer/api';
import { ArrowUp, Loader2, ShieldQuestion, Square } from 'lucide-react';

import type { AgentPermissionRequest, AgentSessionStatus } from '@shared/types/api';

interface PromptComposerProps {
  sessionId: string;
  /** Working directory the session was recorded in */
  cwd: string;
}

const MAX_TEXTAREA_HEIGHT = 200;

function withoutRequest(
  list: AgentPermissionRequest[],
  requestId: string
): AgentPermissionRequest[] {
  return list.filter((p) => p.requestId !== requestId);
}

export const PromptComposer = ({
  sessionId,
  cwd,
}: Readonly<PromptComposerProps>): React.JSX.Element | null => {
  const agent = api.agent;
  const [text, setText] = useState('');
  const [status, setStatus] = useState<AgentSessionStatus>({ sessionId, state: 'idle' });
  const [permissions, setPermissions] = useState<AgentPermissionRequest[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sync with main-process state and subscribe to updates for this session
  useEffect(() => {
    if (!agent) return;
    let cancelled = false;
    void agent.getState(sessionId).then((state) => {
      if (cancelled) return;
      setStatus(state.status);
      setPermissions(state.permissions);
    });
    const offStatus = agent.onStatus((s) => {
      if (s.sessionId === sessionId) setStatus(s);
    });
    const offPermission = agent.onPermission((req) => {
      if (req.sessionId === sessionId) setPermissions((prev) => [...prev, req]);
    });
    const offResolved = agent.onPermissionResolved(({ sessionId: sid, requestId }) => {
      if (sid === sessionId) setPermissions((prev) => withoutRequest(prev, requestId));
    });
    return () => {
      cancelled = true;
      offStatus();
      offPermission();
      offResolved();
    };
  }, [agent, sessionId]);

  // Auto-grow the textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [text]);

  const isRunning = status.state === 'running';

  const send = useCallback(async () => {
    const prompt = text.trim();
    if (!agent || !prompt || isRunning || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await agent.sendPrompt(sessionId, cwd, prompt);
      setText('');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error));
    } finally {
      setSending(false);
    }
  }, [agent, text, isRunning, sending, sessionId, cwd]);

  const stop = useCallback(() => {
    void agent?.interrupt(sessionId);
  }, [agent, sessionId]);

  const respond = useCallback(
    (requestId: string, allow: boolean) => {
      setPermissions((prev) => withoutRequest(prev, requestId));
      void agent?.respondPermission(requestId, allow);
    },
    [agent]
  );

  if (!agent) return null;

  const error = sendError ?? (status.state !== 'running' ? status.error : undefined);

  return (
    <div className="shrink-0 border-t border-border bg-surface px-4 pb-3 pt-2">
      <div className="mx-auto flex max-w-4xl flex-col gap-2">
        {permissions.map((req) => (
          <div
            key={req.requestId}
            className="rounded-lg border border-border-emphasis bg-surface-raised p-3 text-sm"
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
                onClick={() => respond(req.requestId, false)}
                className="rounded-md border border-border px-3 py-1 text-xs text-text-secondary transition-colors hover:bg-surface hover:text-text"
              >
                Deny
              </button>
              <button
                onClick={() => respond(req.requestId, true)}
                className="rounded-md bg-text px-3 py-1 text-xs font-medium text-surface transition-opacity hover:opacity-90"
              >
                Allow
              </button>
            </div>
          </div>
        ))}

        {(isRunning || error) && (
          <div className="flex items-center gap-2 px-1 text-xs">
            {isRunning ? (
              <>
                <Loader2 className="size-3 animate-spin text-text-secondary" />
                <span className="text-text-secondary">
                  {permissions.length > 0 ? 'Waiting for your approval…' : 'Claude is working…'}
                </span>
              </>
            ) : (
              <span className="text-red-400">{error}</span>
            )}
          </div>
        )}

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
              onClick={stop}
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
      </div>
    </div>
  );
};
