/**
 * ModelPickerCard - The app's `/model`: lists the models the CLI offers and
 * switches the session's model (now, or for the next start).
 */

import { useEffect, useState } from 'react';

import { api } from '@renderer/api';
import { activeModelValue } from '@renderer/utils/agentModes';
import { Check, Cpu, Loader2, X } from 'lucide-react';

import type { AgentModel } from '@shared/types/api';

export const ModelPickerCard = ({
  sessionId,
  cwd,
  current,
  onPick,
  onClose,
}: Readonly<{
  sessionId: string;
  cwd: string;
  current: string | undefined;
  onPick: (model: string | null) => void;
  onClose: () => void;
}>): React.JSX.Element => {
  const [models, setModels] = useState<AgentModel[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.agent
      ?.getModels(sessionId, cwd)
      .then((list) => !cancelled && setModels(list))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [sessionId, cwd]);

  return (
    <div className="rounded-lg border border-border-emphasis bg-surface-raised p-3 text-sm shadow-lg">
      <div className="flex items-center gap-2">
        <Cpu className="size-4 text-text-secondary" />
        <span className="flex-1 font-medium text-text">Model</span>
        <button onClick={onClose} title="Close" className="text-text-muted hover:text-text">
          <X className="size-4" />
        </button>
      </div>
      {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
      {!models && !error && (
        <div className="mt-2 flex items-center gap-2 text-xs text-text-muted">
          <Loader2 className="size-3 animate-spin" /> Loading models…
        </div>
      )}
      {models && (
        <div className="mt-2 grid max-h-72 gap-1 overflow-y-auto">
          {models.map((m) => {
            const active = m.value === activeModelValue(current, models);
            return (
              <button
                key={m.value}
                onClick={() => onPick(m.value === 'default' ? null : m.value)}
                className="flex items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface"
              >
                <Check className={`mt-0.5 size-3 shrink-0 ${active ? 'text-text' : 'invisible'}`} />
                <span className="min-w-0">
                  <span className="block text-xs text-text">{m.displayName}</span>
                  {m.description && (
                    <span className="block text-[11px] text-text-muted">{m.description}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
