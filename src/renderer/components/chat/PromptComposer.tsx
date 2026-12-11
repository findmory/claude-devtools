/**
 * PromptComposer - Send prompts to the open session from inside the app.
 *
 * Prompts go to the main process, which resumes the session with the Claude
 * Agent SDK. Claude's replies are not rendered here: the CLI appends them to
 * the session JSONL and the chat history above updates through the existing
 * file watcher. State lives in the agent store slice so tab badges, pending
 * bubbles and notifications share it.
 *
 * Input works like the CLI:
 * - `/` at the start opens the command menu, `@` opens file and folder search.
 * - Images can be pasted, dropped, or picked with the + button.
 * - Enter sends, Shift+Enter or Option+Enter adds a line, Esc stops Claude,
 *   Up and Down recall earlier prompts, Ctrl+C clears the input, Shift+Tab
 *   cycles the permission mode.
 * - `/model`, `/mcp`, `/context` and `/resume` without arguments open the
 *   app's own pickers instead of being sent.
 *
 * Layout rules (to keep the chat from jumping):
 * - Permission, question and plan cards (and the model and MCP panels) float above the composer, over the bottom of the chat.
 *   Their height is published as `--composer-overlay` on the session tab root
 *   so the chat can pad its content and keep the last message visible.
 * - Status, Stop and send share one fixed-height row; the composer only grows
 *   when the user types multiple lines or attaches images.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { api } from '@renderer/api';
import { useStore } from '@renderer/store';
import { modelLabel, nextPermissionMode } from '@renderer/utils/agentModes';
import {
  applyCompletion,
  findTrigger,
  formatMention,
  isCaretOnFirstLine,
  isCaretOnLastLine,
  stepHistory,
} from '@renderer/utils/composerInput';
import { isMacOS } from '@renderer/utils/keyboardUtils';
import { ArrowUp, Loader2, MonitorX, Plus, Send, Square, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { AgentRequestCard } from './AgentRequestCards';
import { collectImageFiles, type ComposerImage, readImageFile } from './composerImages';
import { ComposerMenu } from './ComposerMenu';
import { McpServersCard } from './McpServersCard';
import { ModelPickerCard } from './ModelPickerCard';
import { ModeSwitcher } from './ModeSwitcher';
import { PromptQueue } from './PromptQueue';
import { useComposerMenu } from './useComposerMenu';

import type { AgentSessionState } from '@renderer/store/slices/agentSlice';
import type { AgentPermissionMode } from '@shared/types/api';

const SEND_NOW_KEY = isMacOS() ? '⌘Enter' : 'Ctrl+Enter';

interface PromptComposerProps {
  /** Tab hosting the session (for opening its context panel) */
  tabId: string;
  sessionId: string;
  /** Working directory the session was recorded in */
  cwd: string;
  /** Earlier prompts in this session, oldest first (for Up arrow recall) */
  history: string[];
  /** Whether this session's tab is the visible one (enables Esc-to-stop outside the input) */
  isActive: boolean;
}

const MAX_TEXTAREA_HEIGHT = 200;
const OVERLAY_VAR = '--composer-overlay';

const EMPTY_STATE: Omit<AgentSessionState, 'status'> = {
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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Commands the app answers with its own UI when typed without arguments. */
const NATIVE_COMMANDS = new Set(['model', 'mcp', 'context', 'resume']);

type Panel = 'model' | 'mcp' | null;

export const PromptComposer = ({
  tabId,
  sessionId,
  cwd,
  history,
  isActive,
}: Readonly<PromptComposerProps>): React.JSX.Element | null => {
  const agentAvailable = !!api.agent;
  const session = useStore((s) => s.agentSessions[sessionId]);
  const {
    agentLoadState,
    agentSendPrompt,
    agentInterrupt,
    agentRespondPermission,
    agentOpenInTerminal,
    agentSetPermissionMode,
    agentSetModel,
    agentQueuePrompt,
    agentRemoveQueued,
    agentMoveQueued,
    agentClearQueue,
    agentSendQueuedNow,
    agentResumeQueue,
    openCommandPalette,
    setContextPanelVisibleForTab,
  } = useStore(
    useShallow((s) => ({
      agentLoadState: s.agentLoadState,
      agentSendPrompt: s.agentSendPrompt,
      agentInterrupt: s.agentInterrupt,
      agentRespondPermission: s.agentRespondPermission,
      agentOpenInTerminal: s.agentOpenInTerminal,
      agentSetPermissionMode: s.agentSetPermissionMode,
      agentSetModel: s.agentSetModel,
      agentQueuePrompt: s.agentQueuePrompt,
      agentRemoveQueued: s.agentRemoveQueued,
      agentMoveQueued: s.agentMoveQueued,
      agentClearQueue: s.agentClearQueue,
      agentSendQueuedNow: s.agentSendQueuedNow,
      agentResumeQueue: s.agentResumeQueue,
      openCommandPalette: s.openCommandPalette,
      setContextPanelVisibleForTab: s.setContextPanelVisibleForTab,
    }))
  );

  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [images, setImages] = useState<ComposerImage[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [menuIndex, setMenuIndex] = useState(0);
  /** Trigger start dismissed with Esc; the menu stays closed until the token changes */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  /** Modes the CLI refused this session (skipped by Shift+Tab) */
  const [refusedModes, setRefusedModes] = useState<ReadonlySet<AgentPermissionMode>>(new Set());
  const draftRef = useRef('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const status = session?.status ?? { sessionId, state: 'idle' as const };
  const { permissions, sendError, queuedPrompts, queuePaused } = session ?? EMPTY_STATE;
  const isRunning = status.state === 'running';
  const runningElsewhere = !!status.runningElsewhere;
  const permissionMode = status.permissionMode ?? 'default';

  const rawTrigger = useMemo(() => findTrigger(text, caret), [text, caret]);
  const isDismissed = dismissedAt !== null && rawTrigger?.start === dismissedAt;
  const trigger = isDismissed ? null : rawTrigger;
  const menu = useComposerMenu(sessionId, cwd, trigger);
  const selectedIndex = Math.min(menuIndex, Math.max(menu.items.length - 1, 0));

  useEffect(() => {
    void agentLoadState(sessionId, cwd);
  }, [agentLoadState, sessionId, cwd]);

  // New token → start at the top of the menu
  useEffect(() => {
    setMenuIndex(0);
  }, [trigger?.kind, trigger?.query]);

  // Re-arm a dismissed menu once its token is gone
  useEffect(() => {
    if (dismissedAt !== null && rawTrigger?.start !== dismissedAt) setDismissedAt(null);
  }, [rawTrigger, dismissedAt]);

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

  // Esc stops Claude from anywhere in the visible tab, unless another input or menu has focus
  useEffect(() => {
    if (!isActive || !isRunning) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || isEditableTarget(e.target)) return;
      void agentInterrupt(sessionId);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isActive, isRunning, agentInterrupt, sessionId]);

  const setTextAndCaret = useCallback((next: string, nextCaret = next.length) => {
    setText(next);
    setCaret(nextCaret);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }, []);

  const clearInput = useCallback(() => {
    setTextAndCaret('');
    setImages([]);
    setHistoryIndex(null);
    setLocalError(null);
  }, [setTextAndCaret]);

  const changeMode = useCallback(
    async (mode: AgentPermissionMode) => {
      const ok = await agentSetPermissionMode(sessionId, cwd, mode);
      if (!ok) setRefusedModes((prev) => new Set(prev).add(mode));
    },
    [agentSetPermissionMode, sessionId, cwd]
  );

  /** Open the app's own UI for a bare native command. Returns false for other commands. */
  const runNativeCommand = useCallback(
    (prompt: string): boolean => {
      const match = /^\/(\S+)$/.exec(prompt.trim());
      const name = match?.[1];
      if (!name || !NATIVE_COMMANDS.has(name)) return false;
      clearInput();
      if (name === 'model') setPanel('model');
      else if (name === 'mcp') setPanel('mcp');
      else if (name === 'context') setContextPanelVisibleForTab(tabId, true);
      else openCommandPalette();
      return true;
    },
    [clearInput, setContextPanelVisibleForTab, tabId, openCommandPalette]
  );

  /**
   * Send the composer's prompt. While Claude is running, `steer` pushes it into the running
   * turn; otherwise it is queued for after the run.
   */
  const sendText = useCallback(
    async (prompt: string, attachments: ComposerImage[], steer = false) => {
      if (attachments.length === 0 && runNativeCommand(prompt)) return;
      if ((!prompt.trim() && attachments.length === 0) || sending || runningElsewhere) {
        return;
      }
      if (isRunning && !steer) {
        agentQueuePrompt(sessionId, cwd, { text: prompt.trim(), images: attachments });
        clearInput();
        return;
      }
      setSending(true);
      clearInput();
      const ok = await agentSendPrompt(sessionId, cwd, {
        text: prompt.trim(),
        images: attachments.map(({ mediaType, data }) => ({ mediaType, data })),
      });
      if (!ok) {
        setTextAndCaret(prompt);
        setImages(attachments);
      }
      setSending(false);
    },
    [
      runNativeCommand,
      isRunning,
      sending,
      runningElsewhere,
      clearInput,
      agentQueuePrompt,
      agentSendPrompt,
      sessionId,
      cwd,
      setTextAndCaret,
    ]
  );

  /** Move a queued prompt back into the composer (only when the composer is empty). */
  const editQueued = useCallback(
    (id: string) => {
      const item = queuedPrompts.find((p) => p.id === id);
      if (!item || text.trim() || images.length > 0) return;
      agentRemoveQueued(sessionId, id);
      setImages(item.images);
      setTextAndCaret(item.text);
    },
    [queuedPrompts, text, images.length, agentRemoveQueued, sessionId, setTextAndCaret]
  );

  const openInTerminal = useCallback(
    (prompt?: string) => {
      clearInput();
      void agentOpenInTerminal(sessionId, cwd, prompt);
    },
    [clearInput, agentOpenInTerminal, sessionId, cwd]
  );

  /** Apply a menu row. `submit` (Enter) runs argument-less commands right away. */
  const chooseMenuItem = useCallback(
    (index: number, submit: boolean) => {
      const entry = menu.entries[index];
      if (!entry || !trigger) return;
      if (entry.kind === 'terminal') {
        openInTerminal();
        return;
      }
      if (entry.kind === 'command') {
        const { command } = entry;
        const commandText = `/${command.name}`;
        if (command.terminalOnly) {
          openInTerminal(commandText);
          return;
        }
        const completed = applyCompletion(text, trigger, commandText);
        if (submit && !command.argumentHint && completed.text.trim() === commandText) {
          void sendText(commandText, images);
          return;
        }
        setTextAndCaret(completed.text, completed.caret);
        return;
      }
      const { match } = entry;
      // Folders keep the menu open so the user can keep drilling down
      const completed = match.isDir
        ? applyCompletion(text, trigger, `@${match.path}/`, { trailingSpace: false })
        : applyCompletion(text, trigger, formatMention(match.path));
      setTextAndCaret(completed.text, completed.caret);
    },
    [menu.entries, trigger, text, images, openInTerminal, sendText, setTextAndCaret]
  );

  const addImageFiles = useCallback(async (files: File[]) => {
    const results = await Promise.allSettled(files.map((f) => readImageFile(f)));
    const added: ComposerImage[] = [];
    const errors: string[] = [];
    for (const r of results) {
      if (r.status === 'fulfilled') added.push(r.value);
      else errors.push(r.reason instanceof Error ? r.reason.message : 'Could not add image');
    }
    if (added.length) setImages((prev) => [...prev, ...added]);
    setLocalError(errors[0] ?? null);
  }, []);

  const removeImage = useCallback((id: string) => {
    setImages((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>): void => {
    const { images: files } = collectImageFiles(Array.from(e.clipboardData.files));
    if (files.length === 0) return;
    // Screenshots arrive as files only; keep any text that came along
    if (!e.clipboardData.getData('text/plain')) e.preventDefault();
    void addImageFiles(files);
  };

  const handleDrop = (e: React.DragEvent): void => {
    setDragging(false);
    if (!e.dataTransfer.files.length || runningElsewhere) return;
    e.preventDefault();
    const { images: files, rejected } = collectImageFiles(Array.from(e.dataTransfer.files));
    if (files.length) void addImageFiles(files);
    if (rejected) setLocalError('Only images can be dropped here. Type @ to mention a file.');
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const input = e.currentTarget;
    const { images: files, rejected } = collectImageFiles(Array.from(input.files ?? []));
    // Reset so picking the same file again still fires onChange
    input.value = '';
    if (files.length) void addImageFiles(files);
    if (rejected) setLocalError('Only PNG, JPEG, GIF and WebP images can be attached.');
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const menuActive = menu.open && (menu.items.length > 0 || menu.loading);

    if (menuActive) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const count = menu.items.length;
        if (count === 0) return;
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        setMenuIndex((selectedIndex + delta + count) % count);
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey && !e.altKey) || (e.key === 'Tab' && !e.shiftKey)) {
        if (menu.items.length > 0) {
          e.preventDefault();
          chooseMenuItem(selectedIndex, e.key === 'Enter');
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (trigger) setDismissedAt(trigger.start);
        return;
      }
    }

    if (e.key === 'Tab' && e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      void changeMode(nextPermissionMode(permissionMode, refusedModes));
      return;
    }

    if (e.key === 'Enter') {
      if (e.shiftKey) return; // textarea inserts the newline
      e.preventDefault();
      if (e.altKey) {
        const start = el.selectionStart;
        const next = `${text.slice(0, start)}\n${text.slice(el.selectionEnd)}`;
        setTextAndCaret(next, start + 1);
        return;
      }
      void sendText(text, images, e.metaKey || e.ctrlKey);
      return;
    }

    if (e.key === 'Escape') {
      if (isRunning) {
        e.preventDefault();
        void agentInterrupt(sessionId);
      }
      return;
    }

    if (e.key === 'c' && e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      clearInput();
      return;
    }

    const noSelection = el.selectionStart === el.selectionEnd;
    if (e.key === 'ArrowUp' && noSelection && isCaretOnFirstLine(text, el.selectionStart)) {
      if (historyIndex === null) draftRef.current = text;
      const step = stepHistory(history, historyIndex, 'older', draftRef.current);
      if (step) {
        e.preventDefault();
        setHistoryIndex(step.index);
        setTextAndCaret(step.text);
      }
      return;
    }
    if (
      e.key === 'ArrowDown' &&
      noSelection &&
      historyIndex !== null &&
      isCaretOnLastLine(text, el.selectionStart)
    ) {
      const step = stepHistory(history, historyIndex, 'newer', draftRef.current);
      if (step) {
        e.preventDefault();
        setHistoryIndex(step.index);
        setTextAndCaret(step.text);
      }
    }
  };

  if (!agentAvailable) return null;

  const error = localError ?? sendError ?? (isRunning ? undefined : status.error);
  let statusText = error;
  if (isRunning) {
    statusText = permissions.length > 0 ? 'Waiting for your answer…' : 'Claude is working…';
  }
  const canSend = (!!text.trim() || images.length > 0) && !sending;

  return (
    <div className="relative shrink-0 border-t border-border bg-surface px-4 pb-3 pt-2">
      {/* Floating card stack: sits over the bottom of the chat instead of pushing it */}
      <div
        ref={overlayRef}
        className="pointer-events-none absolute inset-x-0 bottom-full z-20 px-4 pb-2"
      >
        <div className="pointer-events-auto mx-auto flex max-h-[50vh] max-w-4xl flex-col gap-2 overflow-y-auto">
          {panel === 'model' && (
            <ModelPickerCard
              sessionId={sessionId}
              cwd={cwd}
              current={status.model}
              onPick={(model) => {
                setPanel(null);
                void agentSetModel(sessionId, cwd, model);
              }}
              onClose={() => setPanel(null)}
            />
          )}
          {panel === 'mcp' && (
            <McpServersCard sessionId={sessionId} cwd={cwd} onClose={() => setPanel(null)} />
          )}
          {permissions.map((request) => (
            <AgentRequestCard
              key={request.requestId}
              request={request}
              onRespond={(decision) =>
                void agentRespondPermission(sessionId, request.requestId, decision)
              }
            />
          ))}
        </div>
      </div>

      <div className="mx-auto flex max-w-4xl flex-col gap-1.5">
        {!runningElsewhere && (
          <PromptQueue
            items={queuedPrompts}
            paused={queuePaused}
            canEdit={!text.trim() && images.length === 0}
            onMove={(id, direction) => agentMoveQueued(sessionId, id, direction)}
            onEdit={editQueued}
            onSendNow={(id) => void agentSendQueuedNow(sessionId, cwd, id)}
            onRemove={(id) => agentRemoveQueued(sessionId, id)}
            onResume={() => agentResumeQueue(sessionId, cwd)}
            onClear={() => agentClearQueue(sessionId)}
          />
        )}
        {runningElsewhere ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2.5 text-xs text-text-secondary">
            <MonitorX className="size-4 shrink-0" />
            <span>
              This session is open in another Claude Code process, such as a terminal. Close it
              there to continue here.
            </span>
          </div>
        ) : (
          // Drop target for images; keyboard users paste instead
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- drag-and-drop zone
          <div
            className={`relative rounded-xl border bg-surface-raised px-3 py-2 transition-shadow ${
              dragging
                ? 'border-blue-400'
                : 'border-[color:var(--composer-accent)] focus-within:shadow-[0_0_0_1px_var(--composer-accent)]'
            }`}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            {menu.open && (
              <ComposerMenu
                title={menu.title}
                items={menu.items}
                selectedIndex={selectedIndex}
                loading={menu.loading}
                error={menu.error}
                emptyText={menu.emptyText}
                onSelect={(index) => chooseMenuItem(index, false)}
                onHover={setMenuIndex}
              />
            )}

            {images.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {images.map((img) => (
                  <div key={img.id} className="group relative">
                    <img
                      src={img.url}
                      alt={img.name}
                      title={img.name}
                      className="size-14 rounded-md border border-border object-cover"
                    />
                    <button
                      onClick={() => removeImage(img.id)}
                      title="Remove image"
                      className="absolute -right-1.5 -top-1.5 hidden size-4 items-center justify-center rounded-full bg-text text-surface group-hover:flex"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                multiple
                hidden
                onChange={handleFilePick}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach images"
                aria-label="Attach images"
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text"
              >
                <Plus className="size-4" />
              </button>
              <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setCaret(e.target.selectionStart);
                  setHistoryIndex(null);
                  setLocalError(null);
                }}
                onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                onBlur={() => setDismissedAt(rawTrigger?.start ?? null)}
                onFocus={() => setDismissedAt(null)}
                rows={1}
                placeholder={
                  isRunning
                    ? `Claude is working… Enter to queue · ${SEND_NOW_KEY} to send now · Esc to stop`
                    : 'Message Claude · / for commands · @ for files'
                }
                className="max-h-[200px] min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-6 text-text placeholder:text-text-muted focus:outline-none"
              />
              {isRunning ? (
                <>
                  <button
                    onClick={() => void sendText(text, images, true)}
                    disabled={!canSend}
                    title={`Send now, into the current turn (${SEND_NOW_KEY})`}
                    aria-label="Send now"
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface hover:text-text disabled:opacity-30"
                  >
                    <Send className="size-3.5" />
                  </button>
                  <button
                    onClick={() => void agentInterrupt(sessionId)}
                    title="Stop (Esc)"
                    className="flex size-7 shrink-0 items-center justify-center rounded-md bg-text text-surface transition-opacity hover:opacity-90"
                  >
                    <Square className="size-3 fill-current" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => void sendText(text, images)}
                  disabled={!canSend}
                  title="Send (Enter)"
                  className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[color:var(--composer-accent)] text-[color:var(--composer-accent-text)] transition-opacity hover:opacity-90 disabled:opacity-30"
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
        )}

        {/* Fixed-height status row: never changes the composer's height */}
        <div className="flex h-4 items-center gap-2 px-1 text-xs">
          {isRunning && <Loader2 className="size-3 shrink-0 animate-spin text-text-secondary" />}
          <span
            title={statusText}
            className={`min-w-0 flex-1 truncate ${isRunning ? 'text-text-secondary' : 'text-red-400'}`}
          >
            {statusText}
          </span>
          {!runningElsewhere && (
            <>
              <button
                onClick={() => setPanel((p) => (p === 'model' ? null : 'model'))}
                title="Model (/model)"
                className="shrink-0 rounded px-1 text-text-muted hover:bg-surface-raised hover:text-text"
              >
                {modelLabel(status.model)}
              </button>
              <ModeSwitcher mode={permissionMode} onChange={(m) => void changeMode(m)} />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
