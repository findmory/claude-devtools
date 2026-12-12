/**
 * FontField - a CSS font-family list with suggestions, a preview and a reset.
 * Empty means the built-in stack. The user's font always keeps the built-in stack as a fallback.
 */

import { useState } from 'react';

import { FONT_VALUE_MAX, fontStack, isSafeFontFamily } from '@shared/theme/typography';

interface FontFieldProps {
  readonly id: 'ui' | 'code';
  readonly label: string;
  readonly description: string;
  readonly value: string | null;
  readonly fallback: string;
  readonly suggestions: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (value: string | null) => void;
}

const PREVIEW: Record<FontFieldProps['id'], string> = {
  ui: 'The quick brown fox jumps over the lazy dog',
  code: 'const answer = items.filter((x) => x > 0);',
};

export const FontField = ({
  id,
  label,
  description,
  value,
  fallback,
  suggestions,
  disabled,
  onChange,
}: FontFieldProps): React.JSX.Element => {
  const [text, setText] = useState(value ?? '');
  const [invalid, setInvalid] = useState(false);

  // Reset the text when the value changes from outside (adjusting state during render)
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value ?? '');
    setInvalid(false);
  }

  const commit = (): void => {
    const trimmed = text.trim();
    if (trimmed === '') {
      setInvalid(false);
      if (value !== null) onChange(null);
      return;
    }
    if (!isSafeFontFamily(trimmed)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (trimmed !== value) onChange(trimmed);
  };

  const listId = `font-${id}-suggestions`;

  return (
    <div className="border-b py-3" style={{ borderColor: 'var(--color-border-subtle)' }}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
            {label}
          </div>
          <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {description}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            data-testid={`font-${id}-input`}
            aria-label={label}
            aria-invalid={invalid}
            list={listId}
            value={text}
            placeholder="Default"
            disabled={disabled}
            maxLength={FONT_VALUE_MAX}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className="w-56 rounded-md border px-2 py-1 text-sm disabled:opacity-60"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: invalid ? 'var(--tool-result-error-text)' : 'var(--color-border)',
              color: 'var(--color-text)',
            }}
          />
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {value !== null && (
            <button
              type="button"
              data-testid={`font-${id}-reset`}
              disabled={disabled}
              onClick={() => onChange(null)}
              className="text-xs underline disabled:opacity-50"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Reset
            </button>
          )}
        </div>
      </div>
      {invalid && (
        <div className="pt-1 text-xs" style={{ color: 'var(--tool-result-error-text)' }}>
          Use a font name or a comma-separated list of fonts.
        </div>
      )}
      <div
        data-testid={`font-${id}-preview`}
        className="truncate pt-2 text-sm"
        style={{ fontFamily: fontStack(value, fallback), color: 'var(--color-text-secondary)' }}
      >
        {PREVIEW[id]}
      </div>
    </div>
  );
};
