/**
 * ThemePicker - every usable theme with a swatch strip. Clicking a row activates it.
 */

import { useMemo } from 'react';

import { buildThemeOptions } from '@renderer/utils/themeOptions';
import { Check } from 'lucide-react';

import type { ThemeListEntry } from '@shared/theme/types';

interface ThemePickerProps {
  readonly entries: readonly ThemeListEntry[];
  readonly activeId: string;
  readonly disabled?: boolean;
  readonly onSelect: (id: string) => void;
}

export const ThemePicker = ({
  entries,
  activeId,
  disabled = false,
  onSelect,
}: ThemePickerProps): React.JSX.Element => {
  const labels = useMemo(
    () => new Map(buildThemeOptions(entries).map((o) => [o.value, o.label])),
    [entries]
  );

  return (
    <div role="listbox" aria-label="Themes" className="flex flex-col gap-1 py-2">
      {entries.map((entry) => {
        const active = entry.id === activeId;
        return (
          <button
            key={entry.id}
            type="button"
            role="option"
            aria-selected={active}
            data-testid={`theme-row-${entry.id}`}
            disabled={disabled}
            onClick={() => onSelect(entry.id)}
            className="flex items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50"
            style={{
              borderColor: active ? 'var(--color-border-emphasis)' : 'var(--color-border-subtle)',
              backgroundColor: active ? 'var(--color-surface-raised)' : 'transparent',
              color: 'var(--color-text)',
            }}
          >
            <span className="flex shrink-0 overflow-hidden rounded-sm" aria-hidden="true">
              {entry.swatches.map((color, i) => (
                <span
                  key={`${i}-${color}`}
                  data-swatch
                  className="block size-4"
                  style={{ backgroundColor: color }}
                />
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate">{labels.get(entry.id) ?? entry.name}</span>
            {entry.builtIn && (
              <span className="shrink-0 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Built-in
              </span>
            )}
            <span className="flex size-4 shrink-0 items-center justify-center">
              {active && <Check className="size-4" aria-label="Active theme" />}
            </span>
          </button>
        );
      })}
    </div>
  );
};
