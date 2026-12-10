/**
 * PendingPromptBubble - A prompt the user just sent, shown immediately while
 * Claude Code writes it to the session JSONL. Replaced by the real user message
 * once the file watcher picks it up.
 */

import { Loader2 } from 'lucide-react';

export const PendingPromptBubble = ({ text }: Readonly<{ text: string }>): React.JSX.Element => (
  <div className="flex justify-end" data-pending-prompt>
    <div className="max-w-[85%] space-y-2">
      <div className="flex items-center justify-end gap-1.5 text-xs text-text-muted">
        <Loader2 className="size-3 animate-spin" />
        <span>Sending</span>
      </div>
      <div
        className="whitespace-pre-wrap break-words rounded-2xl rounded-br-sm px-4 py-3 text-sm opacity-70"
        style={{
          backgroundColor: 'var(--chat-user-bg)',
          color: 'var(--chat-user-text)',
          border: '1px solid var(--chat-user-border)',
        }}
      >
        {text}
      </div>
    </div>
  </div>
);
