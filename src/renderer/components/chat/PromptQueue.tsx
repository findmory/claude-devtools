/**
 * PromptQueue - prompts waiting to be sent after Claude's current run.
 *
 * Shown above the composer. Purely presentational: PromptComposer wires the
 * callbacks to the agent slice's queue actions.
 */

import { ArrowDown, ArrowUp, Image as ImageIcon, Pencil, Send, X } from 'lucide-react';

import type { QueuedPrompt } from '@renderer/store/slices/agentSlice';

export interface PromptQueueProps {
  items: QueuedPrompt[];
  paused: boolean;
  /** Edit is disabled (with a hint) when the composer already has text */
  canEdit: boolean;
  onMove: (id: string, direction: 'up' | 'down') => void;
  onEdit: (id: string) => void;
  onSendNow: (id: string) => void;
  onRemove: (id: string) => void;
  onResume: () => void;
  onClear: () => void;
}

const ICON_BUTTON =
  'flex size-6 shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-surface hover:text-text disabled:pointer-events-none disabled:opacity-30';

export const PromptQueue = ({
  items,
  paused,
  canEdit,
  onMove,
  onEdit,
  onSendNow,
  onRemove,
  onResume,
  onClear,
}: Readonly<PromptQueueProps>): React.JSX.Element | null => {
  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-surface-raised text-xs">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-text-secondary">
        <span className="font-medium">
          Queued ({items.length}){paused ? ' · Paused' : ''}
        </span>
        <span className="flex-1" />
        {paused && (
          <button
            onClick={onResume}
            className="rounded px-2 py-0.5 text-text transition-colors hover:bg-surface"
          >
            Resume
          </button>
        )}
        <button
          onClick={onClear}
          className="rounded px-2 py-0.5 transition-colors hover:bg-surface hover:text-text"
        >
          Clear all
        </button>
      </div>
      <ul>
        {items.map((item, index) => (
          <li key={item.id} className="flex items-center gap-1 px-3 py-1">
            <span className="min-w-0 flex-1 truncate text-text" title={item.text}>
              {item.text || <span className="text-text-muted">(images only)</span>}
            </span>
            {item.images.length > 0 && (
              <span className="flex shrink-0 items-center gap-0.5 text-text-muted">
                <ImageIcon className="size-3" />
                {item.images.length}
              </span>
            )}
            <button
              onClick={() => onMove(item.id, 'up')}
              disabled={index === 0}
              title="Move up"
              aria-label="Move up"
              className={ICON_BUTTON}
            >
              <ArrowUp className="size-3.5" />
            </button>
            <button
              onClick={() => onMove(item.id, 'down')}
              disabled={index === items.length - 1}
              title="Move down"
              aria-label="Move down"
              className={ICON_BUTTON}
            >
              <ArrowDown className="size-3.5" />
            </button>
            <button
              onClick={() => onEdit(item.id)}
              disabled={!canEdit}
              title={canEdit ? 'Edit' : 'Clear the message box to edit'}
              aria-label="Edit"
              className={ICON_BUTTON}
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              onClick={() => onSendNow(item.id)}
              title="Send now"
              aria-label="Send now"
              className={ICON_BUTTON}
            >
              <Send className="size-3.5" />
            </button>
            <button
              onClick={() => onRemove(item.id)}
              title="Remove"
              aria-label="Remove"
              className={ICON_BUTTON}
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
