/**
 * ColorField - a color with a swatch, the native picker and a hex field.
 * The hex field takes #rgb, #rrggbb or #rrggbbaa. It commits on Enter or blur and reverts on Escape.
 * The native picker has no alpha, so a picker change keeps the previous alpha.
 */

import { useState } from 'react';

import { normalizeHexInput, pickerHex, withPickerValue } from '@shared/theme/edit';

interface ColorFieldProps {
  readonly label: string;
  /** The value in the file, or null when a fallback is in use */
  readonly value: string | null;
  /** The color in use */
  readonly effective: string;
  readonly disabled?: boolean;
  /** Empty text clears the value */
  readonly clearable?: boolean;
  readonly onChange: (value: string | null) => void;
  readonly testId: string;
}

export const ColorField = ({
  label,
  value,
  effective,
  disabled = false,
  clearable = false,
  onChange,
  testId,
}: ColorFieldProps): React.JSX.Element => {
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
      if (clearable) {
        if (value !== null) onChange(null);
      } else {
        setText(value ?? '');
      }
      setInvalid(false);
      return;
    }
    const hex = normalizeHexInput(trimmed);
    if (!hex) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(hex);
    if (hex !== value) onChange(hex);
  };

  return (
    <label className="flex items-center gap-2 py-1 text-sm" style={{ color: 'var(--color-text)' }}>
      <span
        data-testid={`${testId}-swatch`}
        data-fallback={value === null ? 'true' : undefined}
        className="size-5 shrink-0 rounded-sm border"
        style={{
          backgroundColor: effective,
          borderColor: 'var(--color-border-emphasis)',
          opacity: value === null ? 0.5 : 1,
        }}
        aria-hidden="true"
      />
      <span className="w-28 shrink-0 truncate">{label}</span>
      <input
        type="color"
        data-testid={`${testId}-picker`}
        aria-label={`${label} color picker`}
        value={pickerHex(value ?? effective)}
        disabled={disabled}
        onChange={(e) => onChange(withPickerValue(e.target.value, value))}
        className="h-6 w-8 shrink-0 cursor-pointer bg-transparent disabled:cursor-default"
      />
      <input
        type="text"
        data-testid={`${testId}-hex`}
        aria-label={`${label} hex`}
        aria-invalid={invalid}
        value={text}
        placeholder={effective}
        disabled={disabled}
        spellCheck={false}
        maxLength={9}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            setText(value ?? '');
            setInvalid(false);
          }
        }}
        className="w-28 rounded-md border px-2 py-0.5 font-mono text-xs disabled:opacity-60"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: invalid ? 'var(--tool-result-error-text)' : 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      />
    </label>
  );
};
