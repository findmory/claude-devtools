/**
 * ThemeActions - actions on the active theme, plus importing new ones.
 */

import { useState } from 'react';

import { defaultDuplicateName } from '@shared/theme/edit';

import { DuplicateThemeForm } from './DuplicateThemeForm';
import { PasteThemeForm } from './PasteThemeForm';

import type { ThemeDuplicateMode, ThemeFile } from '@shared/theme/types';

interface ThemeActionsProps {
  readonly theme: ThemeFile;
  readonly builtIn: boolean;
  readonly busy: boolean;
  readonly onDuplicate: (name: string, mode: ThemeDuplicateMode) => void;
  readonly onRename: (name: string) => void;
  readonly onDelete: () => void;
  readonly onExport: () => void;
  readonly onImportFile: () => void;
  readonly onImportText: (text: string) => void;
}

type OpenForm = 'duplicate' | 'rename' | 'paste' | null;

const BUTTON_CLASS = 'rounded-md px-3 py-1.5 text-sm transition-colors disabled:opacity-50';
const BUTTON_STYLE = { backgroundColor: 'var(--color-surface-raised)', color: 'var(--color-text)' };

export const ThemeActions = ({
  theme,
  builtIn,
  busy,
  onDuplicate,
  onRename,
  onDelete,
  onExport,
  onImportFile,
  onImportText,
}: ThemeActionsProps): React.JSX.Element => {
  const [open, setOpen] = useState<OpenForm>(null);
  const [renameText, setRenameText] = useState(theme.name);
  const toggle = (form: OpenForm): void => {
    setRenameText(theme.name);
    setOpen((current) => (current === form ? null : form));
  };
  const close = (): void => setOpen(null);

  return (
    <div className="flex flex-col gap-2 py-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="theme-duplicate"
          disabled={busy}
          onClick={() => toggle('duplicate')}
          className={BUTTON_CLASS}
          style={BUTTON_STYLE}
        >
          Duplicate
        </button>
        {!builtIn && (
          <button
            type="button"
            data-testid="theme-rename"
            disabled={busy}
            onClick={() => toggle('rename')}
            className={BUTTON_CLASS}
            style={BUTTON_STYLE}
          >
            Rename
          </button>
        )}
        {!builtIn && (
          <button
            type="button"
            data-testid="theme-delete"
            disabled={busy}
            onClick={onDelete}
            className={BUTTON_CLASS}
            style={BUTTON_STYLE}
          >
            Delete
          </button>
        )}
        <button
          type="button"
          data-testid="theme-export"
          disabled={busy}
          onClick={onExport}
          className={BUTTON_CLASS}
          style={BUTTON_STYLE}
        >
          Export…
        </button>
        <button
          type="button"
          data-testid="theme-import-file"
          disabled={busy}
          onClick={onImportFile}
          className={BUTTON_CLASS}
          style={BUTTON_STYLE}
        >
          Import file…
        </button>
        <button
          type="button"
          data-testid="theme-import-paste"
          disabled={busy}
          onClick={() => toggle('paste')}
          className={BUTTON_CLASS}
          style={BUTTON_STYLE}
        >
          Paste JSON
        </button>
      </div>
      {open === 'duplicate' && (
        <DuplicateThemeForm
          initialName={defaultDuplicateName(theme.name)}
          busy={busy}
          onSubmit={(name, mode) => {
            onDuplicate(name, mode);
            close();
          }}
          onCancel={close}
        />
      )}
      {open === 'rename' && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = renameText.trim();
            if (name) {
              onRename(name);
              close();
            }
          }}
        >
          <input
            data-testid="rename-name"
            value={renameText}
            maxLength={100}
            onChange={(e) => setRenameText(e.target.value)}
            className="flex-1 rounded-md border px-2 py-1 text-sm"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          />
          <button
            type="submit"
            data-testid="rename-submit"
            disabled={busy || !renameText.trim()}
            className={BUTTON_CLASS}
            style={BUTTON_STYLE}
          >
            Save
          </button>
          <button
            type="button"
            onClick={close}
            className={BUTTON_CLASS}
            style={{ color: 'var(--color-text-secondary)' }}
          >
            Cancel
          </button>
        </form>
      )}
      {open === 'paste' && (
        <PasteThemeForm
          busy={busy}
          onSubmit={(text) => {
            onImportText(text);
            close();
          }}
          onCancel={close}
        />
      )}
    </div>
  );
};
