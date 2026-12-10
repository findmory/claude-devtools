/**
 * ComposerMenu - Popover list above the composer for `/` commands and `@` files.
 * Keyboard handling lives in PromptComposer; this component only renders and
 * reports mouse selection.
 */

import { useEffect, useRef } from 'react';

import { File, Folder, Loader2, SquareSlash, SquareTerminal } from 'lucide-react';

export interface ComposerMenuItem {
  key: string;
  label: string;
  detail?: string;
  hint?: string;
  icon: 'command' | 'file' | 'folder' | 'terminal';
  badge?: string;
}

interface ComposerMenuProps {
  title: string;
  items: ComposerMenuItem[];
  selectedIndex: number;
  loading?: boolean;
  error?: string | null;
  emptyText: string;
  onSelect: (index: number) => void;
  onHover: (index: number) => void;
}

const ICONS = {
  command: SquareSlash,
  file: File,
  folder: Folder,
  terminal: SquareTerminal,
} as const;

export const ComposerMenu = ({
  title,
  items,
  selectedIndex,
  loading,
  error,
  emptyText,
  onSelect,
  onHover,
}: Readonly<ComposerMenuProps>): React.JSX.Element => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  let status: string | null = null;
  if (error) status = error;
  else if (items.length === 0 && !loading) status = emptyText;

  return (
    <div className="absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-lg border border-border-emphasis bg-surface-raised shadow-xl">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 text-[11px] uppercase tracking-wide text-text-muted">
        <span>{title}</span>
        {loading && <Loader2 className="size-3 animate-spin" />}
        <span className="ml-auto normal-case tracking-normal">↑↓ to move · Tab to complete</span>
      </div>
      <div ref={listRef} role="listbox" className="max-h-72 overflow-y-auto py-1">
        {status && <div className="px-3 py-2 text-xs text-text-muted">{status}</div>}
        {items.map((item, index) => {
          const Icon = ICONS[item.icon];
          const selected = index === selectedIndex;
          return (
            <div
              key={item.key}
              role="option"
              aria-selected={selected}
              tabIndex={-1}
              data-index={index}
              onMouseDown={(e) => {
                // Keep focus in the textarea
                e.preventDefault();
                onSelect(index);
              }}
              onMouseMove={() => {
                if (!selected) onHover(index);
              }}
              className={`flex cursor-pointer items-baseline gap-2 px-3 py-1.5 text-sm ${
                selected ? 'bg-surface text-text' : 'text-text-secondary'
              }`}
            >
              <Icon className="size-3.5 shrink-0 translate-y-0.5 text-text-muted" />
              <span className="shrink-0 font-mono text-[13px] text-text">{item.label}</span>
              {item.hint && (
                <span className="shrink-0 font-mono text-xs text-text-muted">{item.hint}</span>
              )}
              {item.detail && <span className="min-w-0 truncate text-xs">{item.detail}</span>}
              {item.badge && (
                <span className="ml-auto shrink-0 rounded border border-border px-1.5 text-[10px] text-text-muted">
                  {item.badge}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
