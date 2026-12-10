/**
 * ToolDefaultsRow - Pick which tool calls start open inside a Claude response.
 * One chip per known tool, plus "Other tools" for everything else (MCP tools included).
 */

import { KNOWN_TOOLS, OTHER_TOOLS } from '@renderer/utils/displayItemDefaults';

interface ToolDefaultsRowProps {
  readonly selected: readonly string[];
  readonly onChange: (tools: string[]) => void;
  readonly disabled?: boolean;
}

const OPTIONS: { value: string; label: string }[] = [
  ...KNOWN_TOOLS.map((name) => ({ value: name, label: name })),
  { value: OTHER_TOOLS, label: 'Other tools' },
];

export const ToolDefaultsRow = ({
  selected,
  onChange,
  disabled = false,
}: ToolDefaultsRowProps): React.JSX.Element => {
  const selectedSet = new Set(selected);

  const toggle = (value: string): void => {
    if (disabled) return;
    const next = new Set(selectedSet);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    // Keep the settings order so the saved list is stable
    onChange(OPTIONS.map((o) => o.value).filter((v) => next.has(v)));
  };

  return (
    <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
      <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
        Open tool calls by default
      </div>
      <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
        Tool calls you pick show their input and result without clicking
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {OPTIONS.map(({ value, label }) => {
          const on = selectedSet.has(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => toggle(value)}
              className="rounded-md border px-2 py-0.5 text-xs transition-colors disabled:opacity-50"
              style={{
                borderColor: on ? '#818cf8' : 'var(--color-border-emphasis)',
                backgroundColor: on ? 'rgba(129, 140, 248, 0.15)' : 'transparent',
                color: on ? 'var(--color-text)' : 'var(--color-text-muted)',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
