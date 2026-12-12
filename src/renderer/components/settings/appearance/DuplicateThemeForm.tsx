/**
 * DuplicateThemeForm - name and copy mode for Duplicate.
 * Follow palette drops locked colors so palette edits reach everything. Exact copy keeps them.
 */

import { useState } from 'react';

import type { ThemeDuplicateMode } from '@shared/theme/types';

interface DuplicateThemeFormProps {
  readonly initialName: string;
  readonly busy: boolean;
  readonly onSubmit: (name: string, mode: ThemeDuplicateMode) => void;
  readonly onCancel: () => void;
}

const MODES: readonly { mode: ThemeDuplicateMode; label: string; hint: string }[] = [
  {
    mode: 'follow-palette',
    label: 'Follow palette',
    hint: 'Palette edits change every color. It may not look identical at first.',
  },
  {
    mode: 'exact',
    label: 'Exact copy',
    hint: 'Looks identical. Locked colors ignore palette edits.',
  },
];

export const DuplicateThemeForm = ({
  initialName,
  busy,
  onSubmit,
  onCancel,
}: DuplicateThemeFormProps): React.JSX.Element => {
  const [name, setName] = useState(initialName);
  const [mode, setMode] = useState<ThemeDuplicateMode>('follow-palette');
  const trimmed = name.trim();

  return (
    <form
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text)' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed) onSubmit(trimmed, mode);
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          Name
        </span>
        <input
          data-testid="duplicate-name"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          className="rounded-md border px-2 py-1"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            color: 'var(--color-text)',
          }}
        />
      </label>
      {MODES.map((m) => (
        <div key={m.mode} className="flex items-start gap-2">
          <input
            type="radio"
            id={`duplicate-mode-${m.mode}`}
            name="duplicate-mode"
            data-testid={`duplicate-mode-${m.mode}`}
            checked={mode === m.mode}
            onChange={() => setMode(m.mode)}
            className="mt-1"
          />
          <label htmlFor={`duplicate-mode-${m.mode}`}>
            <span className="font-medium">{m.label}</span>
            <span className="block text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {m.hint}
            </span>
          </label>
        </div>
      ))}
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="duplicate-submit"
          disabled={busy || !trimmed}
          className="rounded-md px-3 py-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' }}
        >
          Duplicate
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
};
