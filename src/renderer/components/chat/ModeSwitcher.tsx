/**
 * ModeSwitcher - Permission mode chip in the composer's status row.
 * Click to pick a mode; Shift+Tab in the composer cycles (handled there).
 */

import { useEffect, useRef, useState } from 'react';

import { MODE_CYCLE, MODE_DESCRIPTIONS, MODE_LABELS } from '@renderer/utils/agentModes';
import { Check, ChevronUp } from 'lucide-react';

import type { AgentPermissionMode } from '@shared/types/api';

const MODE_COLORS: Partial<Record<AgentPermissionMode, string>> = {
  acceptEdits: 'text-violet-400',
  plan: 'text-teal-400',
  auto: 'text-amber-400',
  bypassPermissions: 'text-red-400',
};

export const ModeSwitcher = ({
  mode,
  disabled,
  onChange,
}: Readonly<{
  mode: AgentPermissionMode;
  disabled?: boolean;
  onChange: (mode: AgentPermissionMode) => void;
}>): React.JSX.Element => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    // Capture phase: close the menu before the composer's Esc-to-stop listener sees the key
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const modes = MODE_CYCLE.includes(mode) ? MODE_CYCLE : [...MODE_CYCLE, mode];

  return (
    <div ref={rootRef} className="relative">
      <button
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        title="Permission mode (Shift+Tab to cycle)"
        className={`flex items-center gap-1 rounded px-1 hover:bg-surface-raised disabled:opacity-50 ${
          MODE_COLORS[mode] ?? 'text-text-muted'
        }`}
      >
        {MODE_LABELS[mode]}
        <ChevronUp className="size-3" />
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-1 w-72 overflow-hidden rounded-lg border border-border-emphasis bg-surface-raised py-1 shadow-xl">
          {modes.map((m) => (
            <button
              key={m}
              onClick={() => {
                setOpen(false);
                if (m !== mode) onChange(m);
              }}
              className="flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-surface"
            >
              <Check
                className={`mt-0.5 size-3 shrink-0 ${m === mode ? 'text-text' : 'invisible'}`}
              />
              <span className="min-w-0">
                <span className={`block text-xs ${MODE_COLORS[m] ?? 'text-text'}`}>
                  {MODE_LABELS[m]}
                </span>
                <span className="block text-[11px] text-text-muted">{MODE_DESCRIPTIONS[m]}</span>
              </span>
            </button>
          ))}
          <div className="border-t border-border px-3 pb-0.5 pt-1.5 text-[11px] text-text-muted">
            Shift+Tab cycles modes
          </div>
        </div>
      )}
    </div>
  );
};
