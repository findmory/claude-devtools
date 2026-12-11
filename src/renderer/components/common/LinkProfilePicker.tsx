/**
 * LinkProfilePicker - asks which Chrome profile a link opens in.
 *
 * Shown when a repo has no saved choice, or on Option-click. Keys: 1-9 pick a
 * row, arrows move, Enter opens the highlighted row, Escape cancels without
 * opening. The checkbox saves the pick for the repository.
 * Mount once at the app root.
 */

import { useEffect, useMemo, useState } from 'react';

import { useStore } from '@renderer/store';
import { buildPickerEntries, type PickerEntry } from '@renderer/utils/linkOpening';
import { Check, Globe } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import type { LinkPickerRequest } from '@renderer/store/slices/linkSlice';
import type { LinkTarget } from '@shared/types/linkProfiles';

export const LinkProfilePicker = (): React.JSX.Element | null => {
  const { linkPicker, linkState, resolveLinkPicker, cancelLinkPicker } = useStore(
    useShallow((s) => ({
      linkPicker: s.linkPicker,
      linkState: s.linkState,
      resolveLinkPicker: s.resolveLinkPicker,
      cancelLinkPicker: s.cancelLinkPicker,
    }))
  );
  const picker = useMemo(() => (linkState ? buildPickerEntries(linkState) : null), [linkState]);

  if (!linkPicker || !picker) return null;

  // Mounted fresh per request (it unmounts when the request closes), so its
  // highlight and checkbox start from the defaults every time
  return (
    <PickerDialog
      key={linkPicker.url}
      request={linkPicker}
      entries={picker.entries}
      initialIndex={picker.initialIndex}
      onChoose={(target, remember) => void resolveLinkPicker(target, remember)}
      onCancel={cancelLinkPicker}
    />
  );
};

interface PickerDialogProps {
  request: LinkPickerRequest;
  entries: PickerEntry[];
  initialIndex: number;
  onChoose: (target: LinkTarget, remember: boolean) => void;
  onCancel: () => void;
}

const PickerDialog = ({
  request,
  entries,
  initialIndex,
  onChoose,
  onCancel,
}: Readonly<PickerDialogProps>): React.JSX.Element => {
  const [highlighted, setHighlighted] = useState(initialIndex);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey) return;
      let handled = true;
      if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'ArrowDown') {
        setHighlighted((i) => (i + 1) % entries.length);
      } else if (e.key === 'ArrowUp') {
        setHighlighted((i) => (i - 1 + entries.length) % entries.length);
      } else if (e.key === 'Enter') {
        const entry = entries[highlighted];
        if (entry) onChoose(entry.target, remember);
      } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= entries.length) {
        onChoose(entries[Number(e.key) - 1].target, remember);
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [entries, highlighted, remember, onChoose, onCancel]);

  let host = request.url;
  try {
    host = new URL(request.url).host;
  } catch {
    // keep the raw URL
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button
        className="absolute inset-0 cursor-default"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.6)' }}
        onClick={onCancel}
        aria-label="Cancel"
        tabIndex={-1}
      />
      <div
        className="relative mx-4 w-full max-w-sm rounded-lg border p-5 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="Open link in"
        style={{
          backgroundColor: 'var(--color-surface-overlay)',
          borderColor: 'var(--color-border-emphasis)',
        }}
      >
        <h2 className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>
          Open link in
        </h2>
        <p
          className="mt-1 truncate text-xs"
          style={{ color: 'var(--color-text-muted)' }}
          title={request.url}
        >
          {host}
        </p>

        <div
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`link-picker-${highlighted}`}
          className="mt-3 flex flex-col gap-0.5 outline-none"
        >
          {entries.map((entry, index) => {
            const isHighlighted = index === highlighted;
            return (
              <button
                key={entry.target.kind === 'chrome' ? entry.target.profileDir : 'system'}
                id={`link-picker-${index}`}
                role="option"
                aria-selected={isHighlighted}
                onClick={() => onChoose(entry.target, remember)}
                onMouseEnter={() => setHighlighted(index)}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm"
                style={{
                  backgroundColor: isHighlighted ? 'var(--color-surface-raised)' : 'transparent',
                  color: isHighlighted ? 'var(--color-text)' : 'var(--color-text-secondary)',
                }}
              >
                <span
                  className="w-4 shrink-0 text-center font-mono text-[11px]"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  {index < 9 ? index + 1 : ''}
                </span>
                {entry.target.kind === 'system' && (
                  <Globe
                    className="size-3.5 shrink-0"
                    style={{ color: 'var(--color-text-muted)' }}
                  />
                )}
                <span className="flex-1 truncate">{entry.label}</span>
                {isHighlighted && <Check className="size-3.5 shrink-0 text-indigo-400" />}
              </button>
            );
          })}
        </div>

        <label
          className="mt-4 flex cursor-pointer items-start gap-2 text-xs"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Always open links from <strong>{request.repositoryName}</strong> here
          </span>
        </label>
        <p className="mt-2 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
          Change it later from the repository menu in the sidebar. Option-click a link to choose
          again.
        </p>
      </div>
    </div>
  );
};
