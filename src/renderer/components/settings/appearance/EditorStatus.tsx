/**
 * EditorStatus - the built-in banner, autosave progress and Revert.
 */

import type { ThemeSaveStatus } from '@renderer/store/slices/themeSlice';

interface EditorStatusProps {
  readonly builtIn: boolean;
  readonly canEditFiles: boolean;
  readonly status: ThemeSaveStatus;
  readonly error: string | null;
  readonly canRevert: boolean;
  readonly onRevert: () => void;
}

function statusText(status: ThemeSaveStatus, error: string | null): string | null {
  if (status === 'pending' || status === 'saving') return 'Saving…';
  if (status === 'saved') return 'Saved';
  if (status === 'error') return `Could not save: ${error ?? 'unknown error'}`;
  return null;
}

export const EditorStatus = ({
  builtIn,
  canEditFiles,
  status,
  error,
  canRevert,
  onRevert,
}: EditorStatusProps): React.JSX.Element | null => {
  if (builtIn) {
    return (
      <div
        className="my-2 rounded-md border px-3 py-2 text-xs"
        style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)' }}
      >
        {canEditFiles
          ? 'Built-in theme. Duplicate to edit.'
          : 'Built-in theme. Theme editing needs the desktop app.'}
      </div>
    );
  }
  const text = statusText(status, error);
  if (!text && !canRevert) return null;
  return (
    <div className="flex items-center gap-3 py-1 text-xs" role="status">
      {text && (
        <span
          style={{
            color: status === 'error' ? 'var(--tool-result-error-text)' : 'var(--color-text-muted)',
          }}
        >
          {text}
        </span>
      )}
      {canRevert && (
        <button
          type="button"
          data-testid="theme-revert"
          onClick={onRevert}
          className="underline"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Revert
        </button>
      )}
    </div>
  );
};
