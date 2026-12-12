/**
 * RoleField - one role: derived, a palette slot, or a custom color.
 */

import { isPaletteSlot } from '@shared/theme/palette';
import { isRoleKey } from '@shared/theme/roles';
import { isHexColor } from '@shared/theme/schema';

import { ColorField } from './ColorField';

import type { PaletteFieldModel, RoleFieldModel } from '@shared/theme/edit';

const DERIVED = '';
const CUSTOM = '#custom';

interface RoleFieldProps {
  readonly model: RoleFieldModel;
  readonly palette: readonly PaletteFieldModel[];
  readonly disabled: boolean;
  readonly onChange: (value: string | null) => void;
}

function sourceOf(value: string | null): string {
  if (value === null) return DERIVED;
  if (isPaletteSlot(value)) return value;
  if (isRoleKey(value)) return `role:${value}`;
  return CUSTOM;
}

export const RoleField = ({
  model,
  palette,
  disabled,
  onChange,
}: RoleFieldProps): React.JSX.Element => {
  const source = sourceOf(model.value);

  const handleSource = (next: string): void => {
    if (next === source) return;
    if (next === DERIVED) onChange(null);
    else if (next === CUSTOM) {
      onChange(model.value && isHexColor(model.value) ? model.value : model.effective);
    } else if (!next.startsWith('role:')) onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 py-0.5 text-xs">
      <span
        className="size-4 shrink-0 rounded-sm border"
        style={{ backgroundColor: model.effective, borderColor: 'var(--color-border-emphasis)' }}
        aria-hidden="true"
      />
      <span className="w-44 shrink-0 truncate font-mono" style={{ color: 'var(--color-text)' }}>
        {model.key}
      </span>
      <select
        data-testid={`role-${model.key}-source`}
        aria-label={`${model.key} source`}
        value={source}
        disabled={disabled}
        onChange={(e) => handleSource(e.target.value)}
        className="rounded-md border px-1 py-0.5 disabled:opacity-60"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          color: 'var(--color-text)',
        }}
      >
        <option value={DERIVED}>Derived</option>
        {palette.map((p) => (
          <option key={p.slot} value={p.slot}>
            {p.slot}
          </option>
        ))}
        <option value={CUSTOM}>Custom color</option>
        {source.startsWith('role:') && <option value={source}>Same as {model.value}</option>}
      </select>
      {source === CUSTOM && (
        <ColorField
          testId={`role-${model.key}`}
          label="Color"
          value={model.value}
          effective={model.effective}
          disabled={disabled}
          clearable
          onChange={onChange}
        />
      )}
    </div>
  );
};
