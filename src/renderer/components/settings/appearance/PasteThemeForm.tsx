/**
 * PasteThemeForm - import a theme from pasted JSON (native or VS Code).
 */

import { useState } from 'react';

interface PasteThemeFormProps {
  readonly busy: boolean;
  readonly onSubmit: (text: string) => void;
  readonly onCancel: () => void;
}

export const PasteThemeForm = ({
  busy,
  onSubmit,
  onCancel,
}: PasteThemeFormProps): React.JSX.Element => {
  const [text, setText] = useState('');
  const empty = text.trim().length === 0;

  return (
    <form
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
      style={{ borderColor: 'var(--color-border)' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty) onSubmit(text);
      }}
    >
      <textarea
        data-testid="paste-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        spellCheck={false}
        placeholder="Paste a theme file or a VS Code color theme"
        className="rounded-md border p-2 font-mono text-xs"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          data-testid="paste-submit"
          disabled={busy || empty}
          className="rounded-md px-3 py-1.5 disabled:opacity-50"
          style={{ backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' }}
        >
          Import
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
