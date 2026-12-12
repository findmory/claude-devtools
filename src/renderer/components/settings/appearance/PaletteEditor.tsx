/**
 * PaletteEditor - the 13 palette slots. Empty optional slots show their fallback, dimmed.
 */

import { useMemo } from 'react';

import { paletteFields, setPaletteSlot } from '@shared/theme/edit';

import { ColorField } from './ColorField';

import type { PaletteSlot, ThemeFile } from '@shared/theme/types';

const SLOT_LABELS: Record<PaletteSlot, string> = {
  background: 'Background',
  foreground: 'Foreground',
  selection: 'Selection',
  currentLine: 'Current line',
  comment: 'Comment',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  cyan: 'Cyan',
  blue: 'Blue',
  purple: 'Purple',
  pink: 'Pink',
};

interface PaletteEditorProps {
  readonly theme: ThemeFile;
  readonly readOnly: boolean;
  readonly onChange: (theme: ThemeFile) => void;
}

export const PaletteEditor = ({
  theme,
  readOnly,
  onChange,
}: PaletteEditorProps): React.JSX.Element => {
  const fields = useMemo(() => paletteFields(theme), [theme]);
  return (
    <div className="grid grid-cols-1 gap-x-6 py-2 md:grid-cols-2">
      {fields.map((f) => (
        <ColorField
          key={f.slot}
          testId={`palette-${f.slot}`}
          label={SLOT_LABELS[f.slot]}
          value={f.value}
          effective={f.effective}
          clearable={!f.required}
          disabled={readOnly}
          onChange={(value) => onChange(setPaletteSlot(theme, f.slot, value))}
        />
      ))}
    </div>
  );
};
